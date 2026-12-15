# Ultron runtime starter

`train.py` is a runnable runtime integration example. Its `do_step` function counts
completed items; replace it with your application work. It demonstrates heartbeats,
metrics, periodic and requested checkpoints, stop signals, and an atomic result file.

Run `python train.py --steps 10` in the Ultron remote environment, which supplies
PyTorch for checkpoint serialization. Use `python train.py --steps 20 --resume` to
continue the latest checkpoint. A checkpoint restores execution state independently
of model initialization.

`ultron.project.yaml` records the generic starter mode and any explicit session
hardware preference. This bare
starter does not build a model or configure a training engine. Integrate the two-T4
DDP or eight-device TPU SPMD engine when adding training. Research contracts, task
recipes, and model adaptation are available by scaffolding a non-bare project.
