# A second metric behind a graph (#389) **(tested: `overlays.test.ts`, `useOverlay.test.ts`, `nightHeart.test.ts`, `overlayScale.test.ts`)**

One grey line at a time, picked from the end of the legend ("Compare with"), off by default. It says nothing about a link between the
two: that is the insight engine's job. All in `features/insights/overlay/`.

- **Where**: every `MetricPage` over dates, by itself (`useOverlay`), and the energy balance page. Not inside a day, except heart rate over a
  night's stages (`useNightHeart`), as HRV and breathing rate are one number a night.
- **What**: `OVERLAYS` in `overlays.ts`: every metric with one value per day. A new metric gets a line there (`ask` under the same key as its own
  page, so both share one answer) and, where it makes sense, a place in `SUGGESTED`. Off modules and the page's own metric aren't offered.
- **State**: `?over=hrv` in the address, so a range, zoom or reload keeps it. Nothing is loaded before one is picked.
- **Buckets**: the graph's own. Days average into weeks unless the metric says otherwise (`reduce`, or `perBucket` when the server adds up). No
  data is null: the line breaks and the readout shows a dash. A weight trend stands for six days after its weigh-in.
- **The cursor**: over a night it is where the pointer is, never pulled to a stage's middle, and each layer is read at that minute (`nightReadingAt`);
  a break in the line reads as a dash. A graph over dates picks a bucket that has a value. Heart rate over a night is drawn per minute.
- **Reading it**: no numbers on an axis. The value is in `ChartReadout`'s `behind` line and a column in the list below. The scale is its own
  (`overlayScale`), and a swing under 2% stays a ripple.
- **Pages** whose rows aren't buckets set `dayRows` on the model, or `date` on each row.
