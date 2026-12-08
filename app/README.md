# XIAO sEMG test app

Browser test tool for the firmware in `../acquisition/emg_1khz`. No install, no build step.

## Run

```bash
cd semg-device/app
python server.py          # http://localhost:8765/  (port optional: python server.py 8800)
```

Use Chrome or Edge. Web Bluetooth and Web Serial work only on `localhost` or HTTPS. Without
`server.py` the page still works, but settings cannot be saved (a warning is shown).

## Files

| Path | Purpose |
| --- | --- |
| `index.html` | Layout (mobile first; two columns from 900 px) |
| `css/styles.css` | All styles |
| `settings.json` | Language, default channels, default view, default label, gesture list |
| `server.py` | Serves the files and saves `settings.json` (standard library only) |
| `lang/en.json`, `lang/id.json`, `lang/ms.json` | Translations (`ms` = Bahasa Melayu) |
| `js/main.js` | Entry point |
| `js/config.js` | Constants (must match the firmware) |
| `js/controller/app-controller.js` | Page logic: connections, recording, gestures, settings |
| `js/view/*.js` | Drawing only: plot, controls, sessions table |
| `js/device/*.js` | Device logic: Bluetooth, USB, simulator, frame and packet parsing |
| `js/model/*.js` | Settings, channels, gestures, live signal, session store, recorder |
| `js/export/csv.js` | CSV export of a saved session |
| `js/services/*.js` | Translations and diagnostic log |

## Settings (`settings.json`)

- `language`: `en`, `id` or `ms`.
- `defaultChannels`: `auto` (channels with signal), `none`, `all`, or a list such as `1,3,5`.
- `defaultView`: `amp` or `raw`.
- `defaultLabel`: `rest` or a gesture name.
- `gestures`: list of `{ "name": ..., "hid": 1..12 or null }`. `hid` is the key number the
  firmware types on the PC (1-9, 10 = q, 11 = 0, 12 = w). Gestures without a key are recorded only.

Changes made on the page are written to `settings.json` after a short delay.

## Notes

- Channel selection only chooses what the page shows and saves. The firmware always samples all six.
- Bluetooth shows and records RMS (100 windows per second). USB shows and records raw and
  envelope samples (1000 per second).
- Sessions are kept in the browser (IndexedDB). Each saved session can be downloaded as CSV, or written as WFDB into a folder you choose (WFDB button, Chrome or Edge). The WFDB layout follows GrabMyo: `Session<S>/session<S>_participant<P>/...hea/.dat`, with RECORDS, subject-info.csv, MotionSequence.txt and SHA256SUMS.txt. `<S>` and `<P>` are the codes exactly as typed (for example `SessionS1/sessionS1_participantP01/sessionS1_participantP01_gesture1_trial1.hea`). Bluetooth sessions have no raw samples and are not exported as WFDB. Session and participant codes may use letters and digits only (S1, P01).
- The Excel export of the earlier project is not included.
- Simulator: makes fake data for testing the page without a board.
