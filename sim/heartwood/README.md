# Heartwood: the PULSE simulation

**Every safety deadline is a tree. Every software build adds a ring.**

Heartwood is the interactive front of **PULSE**, our continuous timing-assurance tool for QNX. It explains the problem and the solution without any jargon.

## The problem

Safety machines have deadlines. For example, a car must decide to brake within 50 ms.

These timing rules live in documents and Jira. They get tested once, and then they go stale. Meanwhile, every new software build can quietly make the code a little slower. The test only says pass or fail, so nobody notices the drift until a deadline is actually missed.

## The solution: PULSE

PULSE runs in three steps:

1. **Measure.** It measures every build on QNX 8.0 and writes an evidence file (worst latency, jitter, misses per task).
2. **Check.** It checks each rule and gives a verdict: on track, at risk or missed. It also watches the trend (drift detection) and the tail (a prediction of rare misses).
3. **Report.** It shows the result in Jira and Confluence, names the owner, and lets you ask the Rovo agent: *"which rules got worse, and who owns them?"*

## How to read the forest

| You see | It means |
|---|---|
| A tree | One timing rule (for example, emergency braking within 50 ms) |
| A ring | One software build, from the centre outwards |
| A wide ring | Lots of time to spare |
| A thin ring | The margin is shrinking |
| Amber | PULSE sees a drift: still passing, but getting worse |
| A burnt scar or fire | A deadline was missed |
| Beads climbing the trunk | Live runs being measured. Amber or red beads came close to, or past, the deadline |
| Roots | Teamwork Graph links: owner, Jira issue, build, evidence file |
| The lantern | The ranger, our Rovo agent |
| Weather | Stress tests from `qnx-load`. Wind = low-priority load, lightning = a task at the wrong priority, hail = bursts |
| The strip at the top | The live PULSE pipeline: QNX target → evidence JSON → PULSE checks → Jira and Rovo |

## The story (10 chapters, about 2 minutes in story mode)

1. **Safety has a deadline.** Six real rules; one is on fire.
2. **How to read a tree.**
3. **Without PULSE, nobody looks.** The test says PASS until build 11. Then fire.
4. **With PULSE, the tree warns you.** Amber at build 6, Jira issue opened, fixed in build 7. No fire.
5. **One millisecond, in centimetres.** A core sample of one run in slow motion. At 100 km/h, 1 ms = 2.8 cm.
6. **A thousand runs: averages lie.** From the usual 200-run test, PULSE predicts the rare misses, and 1,000 runs confirm it.
7. **Make weather on purpose: why QNX.** Priority scheduling holds; a wrong priority scars the tree.
8. **Roots: who owns it.** Jira, Confluence, Rovo and Teamwork Graph.
9. **The whole forest.** The Mars Pathfinder scar, the robot regression caught the same day, the noisy airbag with no false alarm.
10. **Your turn.** Drop a real evidence JSON and a new ring grows. Builds then keep arriving live.

## Run it

It's a static site with no build step and no network requests. Everything, including three.js and the fonts, is in `vendor/`.

```bash
python -m http.server 8000
```

Then open `http://localhost:8000`. Opening `index.html` directly from disk won't work, because browsers block ES modules on `file://`.

| Key or link | What it does |
|---|---|
| **T** or `#story` | Story mode: the whole thing plays by itself, for the demo video |
| `#explore` | Skip straight to the live forest |
| **← / →** | Previous / next chapter |
| **Space** | Play the builds |
| **1–6** | Jump to a tree |
| **W** | Cycle the weather |
| **S** | Open the sources |
| **Esc** | Go back |

## Evidence format

Drop any file that follows the PULSE contract (`demo-data/sample_evidence.json` is an example). Each task is matched to a tree by its `task_id`:

| `task_id` contains | Tree |
|---|---|
| `brake` | Emergency braking |
| `bus` | Mars Pathfinder |
| `guard` or `curtain` | Press safety guard |
| `airbag` | Airbag |
| `robot` or `joint` | Robot arm |
| `pace` | Pacemaker |

## Honest notes

- The numbers are a seeded simulation of the PULSE evidence format. They are the same every time, so the story is repeatable.
- The limits are our assumptions, based on public sources: FMVSS 127, ISO 13855, airbag patents, ros2_control, and the PACEMAKER specification.
- Owners are example people.
- The tail estimate is a Gumbel (extreme value) fit. It's an estimate, not a proof.
- The trend detector is a robust baseline plus CUSUM on the 99th percentile.
- All sources are listed in the app (press **S**).

## Files

| File | What it does |
|---|---|
| `src/engine.js` | Builds, runs, verdicts, drift detector, tail estimate, evidence parser |
| `src/forest.js` | The 3D glass forest (three.js): trees, rings, pulses, fire, weather, roots, ranger |
| `src/panels.js` | 2D drawings: ring slices, core sample, dust histogram, sparkline |
| `src/app.js` | Story, Jira-style card, ranger answers, weather reports, live pipeline, evidence drop |

three.js is MIT licensed, and Inter and JetBrains Mono are under the OFL. The licences are in `vendor/licenses`.
