import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// This site describes a project that ships often, and the same fact is written
// down in several places: the release timeline, the prose in the status
// section, and the state chips in the feature list. Those are what rot. The
// page went two releases stale once while staying internally consistent, so
// these tests do not check that the site is current — nothing offline can know
// that — they check that its claims still agree with each other, which is the
// half of the failure a half-finished update leaves behind.

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');

const collapse = (value) => value.replace(/\s+/g, ' ').trim();

function section(className) {
  const found = html.match(new RegExp(`<section class="${className}"[\\s\\S]*?</section>`));
  assert.ok(found, `expected a <section class="${className}"> in index.html`);
  return found[0];
}

function releases() {
  const list = html.match(/<ol class="release-list"[\s\S]*?<\/ol>/);
  assert.ok(list, 'expected the release timeline <ol class="release-list">');

  const entries = [...list[0].matchAll(
    /<a class="release-version" href="([^"]+)"[^>]*>([^<]+)<\/a>\s*<time datetime="([^"]+)">/g,
  )].map(([, href, version, date]) => ({ href, version, date }));

  assert.ok(entries.length > 0, 'expected at least one release in the timeline');
  return entries;
}

function chips(scope) {
  return [...scope.matchAll(/<span class="chip (\w+)">([^<]+)<\/span>/g)].map(
    ([, state, label]) => ({ state, label }),
  );
}

const CARDINALS = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight',
  'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen',
  'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty', 'twenty-one',
  'twenty-two', 'twenty-three', 'twenty-four', 'twenty-five', 'twenty-six',
  'twenty-seven', 'twenty-eight', 'twenty-nine', 'thirty',
];

// The chip's colour carries no meaning to a screen reader, so its text is the
// state. A teal chip reading "In development" is the drift this catches.
const CHIP_LABELS = {
  shipped: 'Shipped',
  building: 'In development',
  planned: 'Planned',
  deferred: 'Deferred',
};

test('the status copy counts the same releases the timeline lists', () => {
  const count = releases().length;
  assert.ok(count < CARDINALS.length, `add cardinals past ${CARDINALS.length - 1}`);

  assert.match(
    collapse(section('status')),
    new RegExp(`\\b${CARDINALS[count]} release milestones since August\\b`),
    `the timeline lists ${count} release milestones, so the status copy should say "${CARDINALS[count]} release milestones since August"`,
  );
});

test('the status copy names the next release by ordinal', () => {
  const next = releases().length + 1;
  const ordinals = [
    'zeroth', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth',
    'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth',
    'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth',
    'eighteenth', 'nineteenth', 'twentieth', 'twenty-first',
    'twenty-second', 'twenty-third', 'twenty-fourth', 'twenty-fifth',
    'twenty-sixth', 'twenty-seventh', 'twenty-eighth', 'twenty-ninth', 'thirtieth', 'thirty-first',
  ];
  assert.ok(next < ordinals.length, `add ordinals past ${ordinals.length - 1}`);
  assert.match(collapse(section('status')), new RegExp(`\\b${ordinals[next]} in preparation\\b`));
});

test('the status copy names the newest release in the timeline', () => {
  const [newest] = releases();
  const named = collapse(section('status')).match(
    /<a class="text-link" href="([^"]*\/releases\/tag\/v([\d.]+))"[^>]*> ?([\d.]+) ?<\/a>/,
  );

  assert.ok(named, 'expected the status copy to link the release you can install today');
  assert.equal(named[2], named[3], 'the status link points at one version and names another');
  assert.equal(
    named[3],
    newest.version,
    `the timeline's newest release is ${newest.version}, so the status copy should offer that one`,
  );
});

test('every release links to the tag it names', () => {
  for (const { href, version } of releases()) {
    assert.ok(
      href.endsWith(`/releases/tag/v${version}`),
      `the ${version} entry links to ${href}, which is a different tag`,
    );
  }
});

function compareVersions(left, right) {
  const a = left.split('.').map(Number);
  const b = right.split('.').map(Number);

  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const difference = (a[i] ?? 0) - (b[i] ?? 0);
    if (difference !== 0) {
      return difference;
    }
  }

  return 0;
}

// Multiple versions may be published on the same day. Versions must still
// descend strictly, and an older version cannot carry a later date.
test('the release timeline runs newest first', () => {
  const entries = releases();

  for (let i = 1; i < entries.length; i += 1) {
    const newer = entries[i - 1];
    const older = entries[i];

    assert.ok(
      compareVersions(newer.version, older.version) > 0,
      `${older.version} is listed above ${newer.version}, so the timeline is out of order`,
    );
    assert.ok(
      older.date <= newer.date,
      `${older.version} (${older.date}) is dated after ${newer.version} (${newer.date})`,
    );
  }
});

test('every feature chip reads as the state it is coloured', () => {
  const found = chips(section('features'));
  assert.ok(found.length > 0, 'expected state chips in the feature list');

  for (const { state, label } of found) {
    assert.ok(
      Object.hasOwn(CHIP_LABELS, state),
      `"${label}" uses an unknown chip state "${state}"`,
    );
    assert.equal(
      label,
      CHIP_LABELS[state],
      `a "${state}" chip reads "${label}", so its colour and its wording disagree`,
    );
  }
});

test('the legend documents exactly the states the feature list uses', () => {
  const features = section('features');
  const legend = features.match(/<ul class="feature-legend"[\s\S]*?<\/ul>/);
  assert.ok(legend, 'expected the <ul class="feature-legend"> status key');

  const documented = [...new Set(chips(legend[0]).map(({ state }) => state))].sort();
  const groups = features.match(/<div class="feature-groups"[\s\S]*<\/div>/);
  assert.ok(groups, 'expected the <div class="feature-groups"> inventory');

  const used = [...new Set(chips(groups[0]).map(({ state }) => state))].sort();

  assert.deepEqual(
    documented,
    used,
    'the status key and the feature list disagree about which states exist',
  );
});

// Publishing a compatible source, target and helper is not completed managed
// update qualification. Change this boundary only alongside recorded acceptance
// evidence, rather than promoting it with the release.
test('optional managed updates keep an in-development feature state', () => {
  const managed = section('features').match(/<li id="managed-updates">[\s\S]*?<\/li>/);
  assert.ok(managed, 'expected the optional managed-update feature and its qualification boundary');
  assert.deepEqual(
    chips(managed[0]),
    [{ state: 'building', label: 'In development' }],
    'publishing a release must not promote unqualified managed updates to Shipped',
  );
  assert.match(collapse(managed[0]), /Optional managed updates/);
});

test('release, feature, roadmap and status copy retain the managed qualification limit', () => {
  const release = section('releases').match(/<ol class="release-list"[^>]*>\s*(<li>[\s\S]*?<\/li>)/);
  assert.ok(release, 'expected the newest release entry');
  const managed = section('features').match(/<li id="managed-updates">[\s\S]*?<\/li>/);
  assert.ok(managed, 'expected the optional managed-update feature');

  for (const [name, content] of Object.entries({
    release: release[1], feature: managed[0], roadmap: section('roadmap'), status: section('status'),
  })) {
    assert.match(
      collapse(content),
      /under disposable VM qualification(?:, not yet qualified for production use|\. Production qualification is pending\.)/,
      `${name} copy must distinguish published code from completed managed-update qualification`,
    );
  }
  assert.match(collapse(release[1]), /Optional managed updates require separate enrollment/);
  const writerRecoveryRelease = [...section('releases').matchAll(/<li>[\s\S]*?<\/li>/g)]
    .find(([entry]) => entry.includes('/releases/tag/v1.7.2"'));
  assert.ok(writerRecoveryRelease, 'expected the release that published helper 0.11.1');
  const writerRecoveryNotes = collapse(writerRecoveryRelease[0]);
  assert.match(
    writerRecoveryNotes,
    /Published 1\.7\.1 and 1\.7\.2 provide a source and newer target for fresh qualification runs/,
    'published source and target do not establish full qualification',
  );
  assert.match(writerRecoveryNotes, /Application updates preserve the installed host helper/);
  assert.match(writerRecoveryNotes, /Replacing an installed host helper with 0\.11\.1 requires a separate, explicit root-only upgrade/);
});

test('the roadmap only points at in-development items while there are some', () => {
  const roadmap = section('roadmap');

  if (/marked <em>in development<\/em> above/.test(collapse(roadmap))) {
    assert.ok(
      chips(section('features')).some(({ state }) => state === 'building'),
      'the roadmap sends the reader to in-development items the feature list no longer has',
    );
  }
});

test('every in-page link points at a section that exists', () => {
  const anchors = [...new Set(
    [...html.matchAll(/href="#([\w-]+)"/g)].map(([, id]) => id),
  )];
  assert.ok(anchors.length > 0, 'expected in-page navigation links');

  for (const id of anchors) {
    assert.ok(
      html.includes(`id="${id}"`),
      `a link points at #${id}, which nothing on the page declares`,
    );
  }
});

// A helper correction may ship while complete managed updates remain unqualified.
// Keep the administrative replacement and trust requirements visible together.
test('the published helper release keeps its separate upgrade and verified-origin boundaries', () => {
  const release = [...section('releases').matchAll(/<li>[\s\S]*?<\/li>/g)]
    .find(([entry]) => entry.includes('/releases/tag/v1.4.5"'));
  assert.ok(release, 'expected the 1.4.5 entry that published helper 0.11.0');
  const helperRelease = collapse(release[0]);
  assert.match(helperRelease, /Host helper 0\.11\.0/);
  assert.match(helperRelease, /existing Docker execs up to ten seconds to settle/);
  assert.match(helperRelease, /No command is exempted/);
  assert.match(helperRelease, /before taking maintenance ownership or stopping writers/);
  assert.match(helperRelease, /TLS and hostname verification stay enabled/);
  assert.match(helperRelease, /on an idle installation/);
  assert.match(helperRelease, /original distribution and transaction UUID/);

  const helper = section('features').match(/<li id="helper-upgrades">[\s\S]*?<\/li>/);
  assert.ok(helper, 'expected the separate helper upgrade feature');
  assert.deepEqual(chips(helper[0]), [{ state: 'shipped', label: 'Shipped' }]);
  assert.match(collapse(helper[0]), /Separate root-only host helper upgrades/);
  assert.match(collapse(section('roadmap')), /accepted 86 of 100 cases/);
  assert.match(collapse(section('status')), /1\.7\.2 publishes host helper 0\.11\.1/);
});
