# Electrode placement protocol (Phase 0 draft)

Status: draft for the self-pilot. Items marked **[confirm]** are not yet decided.

## 1. Scope

- Arm: right forearm, underside (palm side) only. The 2 x 3 array is 9 cm wide, about half the forearm circumference.
- Stage 1 (now): two sensors, A1 and A4, in the middle of the underside of the forearm.
- Stage 2 (later): all six sensors in the 2 x 3 grid below. Stage 2 needs the full layout, which is not yet tested.

## 2. Reference points

- **Wrist crease:** the reference for all distances. The hand is above it.
- **Forearm underside:** the palm side of the forearm. All sensors sit here.
- **Distances** are measured along the forearm, from the wrist crease toward the elbow.

## 3. Layout (stage 2 grid, as designed)

Looking at the underside of the right forearm, the hand is at the top of the picture and the elbow is at the bottom.

```
                 (toward the hand, wrist crease)
                    [ 4 cm gap from the wrist crease to the top row ]

        +----------+----------+----------+
  top   |    A0    |    A1    |    A2    |   row 1  (nearer the wrist)  [confirm]
        +----------+----------+----------+
  bottom|    A3    |    A4    |    A5    |   row 2  (nearer the elbow)  [confirm]
        +----------+----------+----------+
                 (toward the elbow)
```

- Columns run **across** the forearm (left to right as seen from the arm's underside).
- Rows run **along** the forearm.
- The grid starts **4 cm below the wrist crease** (the top edge of row 1).

## 4. Sensor size and spacing

| Item | Value |
|---|---|
| Sensor body, along the arm (vertical in the grid) | 3.4 cm |
| Sensor body, across the arm (width in the grid) | 3.0 cm |
| Gap between sensors across the arm | 0 cm (adjacent, confirmed) |
| Gap between rows along the arm | 0 cm (adjacent, confirmed) |
| Array width around the forearm (3 columns) | 9 cm |
| Array height along the forearm (2 rows) | 6.8 cm |
| Distance from the wrist crease to the top edge | 4 cm (confirmed) |
| Electrode spacing inside one sensor | Set by the module. Check the module datasheet and record it here. |

## 5. Stage 1: A1 and A4 only

- Place **A1** in the top row, middle column, and **A4** in the bottom row, middle column.
- Both sit in the middle of the underside, on the same column, so the pair runs along the arm.
- The centre-to-centre distance between A1 and A4 is 3.4 cm (adjacent rows, no gap).
- The other grid positions (A0, A2, A3, A5) stay empty. Their channels float and show noise. Do not treat their readings as data.

## 6. Skin preparation **[to be decided in the experiment]**

Not fixed yet. Decide the method during the pilot and record the final steps here.

Proposed starting point (not confirmed):

1. Shave the hair where the sensors will sit.
2. Clean with alcohol and let it dry fully.
3. Do not apply lotion on the day of the session.

## 7. Strap tension **[confirmed: good]**

Snug. The sensors must not slide when the hand moves. A finger should only just fit under the strap. Record the tension used in the session log.

## 8. Power and mains interference

- The recording laptop should run on battery when possible. The first noise check will be on battery and on mains, to see whether the 50 Hz interference from the first test goes away.
- Keep the sensor leads away from mains cables and power strips.

## 9. Session log (every session) **[confirmed]**

Record the following for each session:

- Date, time, participant code (no names), and which board and port were used.
- Stage (1 or 2) and which sensors were connected.
- Strap tension and skin preparation done.
- Photo of the sensors on the forearm, taken before recording starts.
- Distance from the wrist crease to the top of the grid, measured.
- Any change during the session (sensor moved, strap loosened).

## 10. Open decisions

1. Confirmed: the array is on the underside only. The 9 cm width covers about half the circumference of the forearm.
2. Confirm that row 1 is nearer the wrist.
3. The skin preparation steps (section 6), to be decided in the experiment.
4. Electrode spacing inside the module (from the datasheet).
