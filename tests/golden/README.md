# Golden harness

`golden_harness.cpp` is compiled on the PC against `lib/emg_dsp/src`. It is used by
`semg-pp-ml/tests/test_deployable.py` (golden test). See `docs/BUILD.md` for the build command.

Inputs and outputs are described at the top of `golden_harness.cpp`.

The optional last two arguments `kq kr` enable the scalar Kalman step
(`ChannelFilter::setKalman`). Without them the output is the filter chain only, as the
sketch runs it. The golden test runs both cases.
