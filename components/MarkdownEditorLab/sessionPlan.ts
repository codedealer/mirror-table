const locations = [
  ['East ferry', 'Nell', 'a torn ticket', 'Someone paid for the whole crossing but never boarded.'],
  ['Salt stairs', 'Orrin', 'a brass hook', 'The lowest step is dry even at high tide.'],
  ['Lantern market', 'Pip', 'a blue wick', 'Every lamp was lit from the same cold flame.'],
  ['Old tollhouse', 'Rin', 'a second ledger', 'The last entry is dated tomorrow.'],
  ['Chapel yard', 'Sol', 'a cracked bell', 'The ringing comes from underground.'],
  ['The three cranes', 'Bess', 'a length of twine', 'The cargo weighs less when the moon is out.'],
  ['High bridge', 'May', 'a folded map', 'There is a door in the shadow of each arch.'],
  ['Lock seven', 'Teo', 'a silver tooth', 'A child saw the river flow uphill.'],
  ['The glassworks', 'Kit', 'a cloudy lens', 'A different city lies beyond the windows.'],
  ['Counting room', 'Wren', 'a wet coin', 'The clerks have been paid to stay home.'],
  ['South quay', 'Ada', 'a green scarf', 'Two boats arrived with the same crew.'],
  ['Dry dock', 'Flint', 'a jar of sand', 'The yard dogs refuse to cross the keel.'],
  ['Signal tower', 'Gale', 'a red flag', 'The beacon answers questions in flashes.'],
  ['Flood gate', 'Elm', 'a wooden key', 'The missing captain is waiting on the other side.'],
];

const scenes = locations.map(([place, witness, clue, rumor], index) => `## ${index + 1} · ${place}

> ${rumor} I would have kept quiet, but the **harbor watch** came looking for me before dawn.
> Ask for *${witness}* if you need a guide.

Give the party a moment to look around. There is a smell of hot iron on the wind, and a line of small white shells runs along the wall at shoulder height. If anyone reaches for a shell, let them hear a few words from the conversation they had on the ferry. Ask which words they would rather no one else heard. This is a chance to bring back a promise or a debt from an earlier scene, not a test of memory.

### Evidence from **${witness}**

- In plain sight: ${clue}, wrapped in a page from the shipping news with the date carefully cut out.
  - **Close inspection:** look for *two matching prints* in the wax.
  - **False lead:** ~~the customs seal~~ was added yesterday.
- Under the table: a **small *silver* compass** pointing toward ${locations[index + 1]?.[0] ?? 'the ferry'}.

1. Offer a bargain. **Safe passage**_today_ or a favor in winter?
2. If they hesitate, advance the clock one step and describe the sound of the harbor chains beginning to turn beneath the street.
3. Note who carries the evidence before moving on.

Keep the inscription verbatim: \`**ebb** + 1\`. See [dock notes](#dock-notes) and ||the captain’s orders||.`);

export const sessionPlan = `# The borrowed tide

A night in the old port · **Four players** · *Three hours*

> The river has gone out and left a second set of streets behind.

Start on the last ferry. Pick three leads from the route below; the rest are ready if the party doubles back. Each witness knows one piece of the truth. Let the players decide which accounts fit together.

${scenes.join('\n\n')}

## Dock notes

| Clock | Consequence |
| --- | --- |
| 3 | Fog closes in |
| 6 | The streets flood |

Leave \\*this literal\\* and **this unfinished

## After the tide

Who took the captain’s place? Write down one thing the river kept.`;
