---
name: design-reference
description: Implement or update an interface to match a Figma design, screenshot, or other visual reference.
---

# Implement a design reference

1. Inspect the reference and existing interface. Identify layout, sizes, spacing, typography, colors, assets, and interaction states; distinguish observed details from assumptions.
2. Account for behavior the reference implies, including overflow, truncation or fades, long content, and resizing. Preserve existing actions and accessibility; use responsive layout rather than copying fixed coordinates blindly.
3. Run the app and compare the rendered result with the reference at the same viewport. Check relevant states and narrow screens, inspect actual styles when needed, and correct discrepancies.
4. Report material uncertainties, missing fonts or assets, and any visual checks that could not be performed. Do not claim an exact match without verifying it.
