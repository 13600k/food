---
name: Yale Menus
description: Every dining hall on one page, readable at a glance on the walk to dinner.
colors:
  mustard: "#f4b92f"
  mustard-tint: "#fdf1d3"
  ink: "#1b1d20"
  muted: "#565c64"
  ground: "#f3f4f5"
  surface: "#ffffff"
  line: "#d9dce0"
  rust: "#8f3a10"
  scrim: "rgb(0 0 0 / 0.5)"
typography:
  body:
    fontFamily: "Figtree Variable, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.45
  page:
    fontSize: "1.5rem"
    fontWeight: 800
  title:
    fontSize: "1.25rem"
    fontWeight: 800
  lead:
    fontSize: "1.125rem"
    fontWeight: 750
  ui:
    fontSize: "0.9375rem"
    fontWeight: 600
  note:
    fontSize: "0.875rem"
    fontWeight: 400
  small:
    fontSize: "0.8125rem"
    fontWeight: 500
rounded:
  sm: "6px"
  md: "10px"
  sheet: "16px"
  pill: "20px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
---

## Overview

A working tool used for half a minute at a time, outdoors at dusk or in a hallway between classes. The header is a solid mustard field; everything below it is quiet so dish names and numbers lead. Light or dark follows the device.

## Colors

Mustard marks the header, the current selection and the main action, always with ink text. It never means good or bad. Rust is only for "check this number" and out-of-date data, always with an icon and words. In dark mode the header drops to a dark surface and mustard stays on selections.

## Typography

One family. Numbers use tabular figures and sit in fixed columns so they can be compared down the list.

## Layout

Three group columns from 960px up; below that, one group at a time with tabs. Dishes every hall in the group serves come first, then the ones only some serve, with the halls named.

## Components

- Dish row: name, hall note, then calories, protein and fiber in columns. The whole row is the button.
- Nutrition card: the same card in a hover panel on desktop and a bottom sheet on phones.
- Number states: `280` published, `~280` AI estimate, `–` not published, `0` a real zero, icon plus words for doubtful numbers.

## Do's and Don'ts

- Do name halls in words. Use the two-letter codes only in phone tabs.
- Don't color nutrition values as good or bad.
- Don't animate page load. Motion is 150 to 200ms and shows a state change.
