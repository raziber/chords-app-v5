---
name: design-reference
description: Implement or update an interface to match a Figma design, screenshot, or other visual reference.
---

# Implement a design reference

1. Inspect the reference and existing interface. Identify layout, sizes, spacing, typography, colors, assets, and interaction states; distinguish observed details from assumptions.
2. Account for implied behavior, including overflow, truncation or fades, long content, and resizing. Trace width and height constraints through parent flex and grid containers, and check for conflicting styles. Preserve actions and accessibility; avoid copying fixed coordinates blindly.
3. Run the app and compare it with the reference at the same viewport. In a browser, check short and long content, narrow screens, and relevant interaction states; inspect computed layout and correct discrepancies. Passing tests or a build do not verify appearance.
4. Report material uncertainties, missing fonts or assets, and any visual checks that could not be performed. Do not claim an exact match without verifying it.
