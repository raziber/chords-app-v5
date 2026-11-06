---
name: design-reference
description: Implement or update an interface to match a Figma design, screenshot, or other visual reference.
---

# Implement a design reference

1. Inspect the reference and existing interface as a whole: identify visual details, structure, interactions, and implied behavior. Distinguish observed requirements from assumptions and missing information.
2. Implement the intended behavior, tracing relevant effects through components, containers, shared styles, and data. Consider content variation, screen sizes, states, accessibility, and existing functionality; avoid copying fixed coordinates blindly.
3. Run the app and compare it with the reference at the same viewport. In a browser, exercise representative content, screen sizes, and interaction states; inspect the actual result and correct discrepancies. Passing tests or a build do not verify appearance or interaction.
4. Report material uncertainties, missing fonts or assets, and any visual checks that could not be performed. Do not claim an exact match without verifying it.
