# Preset colours: subgroups, primary gradients and beats

Decision, 2026-12-07. The user asked: "when there's a lot of orbits keep it simple with primary gradients and a
'beat'; organize into subgroups + color theory". Code: `subgroupsOf` and `groupPreset` in `js/main.js`.

## The rule

- **Few orbits** (no more than the 5 palette gradients): each orbit gets its own whole gradient, as before.
- **Many orbits:** the orbits are sorted into **subgroups**, at most 5:
  - A subgroup is an orbit of a **bigger symmetry group** that contains the active one. Candidates come from the
    menu and the general (catalog) list; the one picked has the most orbits that still fit in 5.
  - So a subgroup is never an arbitrary bin. Its orbits are exactly the ones the bigger group would merge, and the
    colouring shows the coarse symmetry first.
  - If no such group exists, consecutive runs of orbits are used instead.
- **Each subgroup gets one whole primary gradient.** No more cutting gradients into thin slices (before, 96 orbits meant
  slices 1/20 long, close to flat colours of near-identical hue).
- **Inside a subgroup, orbits differ by a beat.** They all show the same full gradient, but orbit i of m is shifted
  by i/m of the gradient's length. As the gradients roll, the orbits of a subgroup light up one after another, in
  rhythm.
- **Cycles keep working.** An orbit made of cycles still gets one copy of the gradient around each cycle; its beat
  shifts that whole copy.

## Why (colour theory)

- **Few hues, far apart.** People reliably tell apart only about 5–8 categorical colours at a glance, and fewer when
  the marks are thin and curved and overlap in depth. Five gradients, each with its own hue family (red-pink, green,
  rainbow, blue, purple), are about that limit. More hues, or slices of the same hue, read as noise.
- **Hue for structure, time for detail.** Hue carries the coarse level: which subgroup an edge belongs to. Within a
  subgroup the hue stays the same and **phase in time** carries the finer level, which orbit. This is the same idea
  as the controller's rolling palettes. On a light sculpture, motion and timing separate things better than more
  colours do.
- **Whole gradients keep their contrast.** Each primary gradient runs from dark to light (black to white for
  red-pink). A whole gradient on every edge keeps that full range, so every edge has bright and dark parts and the
  tubes stay readable against the dark background. A thin slice is nearly one flat colour, often a dark one.
- **Symmetry first.** The colours respect the group: images of an edge always match (a beat is a property of the
  orbit). The coarse colouring is itself the colouring of a larger symmetry group, so the eye reads the nested
  symmetry: same colour means the same bigger orbit, and the beat shows the split into smaller ones.
- **Sound effects follow the same plan.** Each orbit gets its own part of its subgroup's gradient (`effectInfo`), so
  orbits still differ when the microphone drives the colours.
