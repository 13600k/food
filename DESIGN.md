---
name: Yale Menus
description: Every dining hall on one page, readable at a glance on the walk to dinner.
colors:
  salmon: "#f4a598"
  salmon-tint: "#fde8e3"
  cut-edge: "#fff6f0"
  gold-line: "#fa9f2e"
  blue-line: "#1a9fda"
  purple-line: "#aa4196"
  ink: "#1b1d20"
  muted: "#565c64"
  ground: "#ffffff"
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
  display:
    fontFamily: "Bowlby One, Figtree Variable, system-ui, sans-serif"
    fontSize: "4.5rem"
    fontWeight: 400
    lineHeight: 1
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

A working tool used for half a minute at a time, outdoors at dusk or in a hallway between classes. The header is a salmon pink field with the meal's name in big sign-painter letters and a picture of what the colleges are serving, made from the same drawings used in the list. That picture is the one loud thing. Below it, small drawings and college emblems help people find a dish or hall, and dish names and numbers still lead. Light or dark follows the device.

## Colors

Salmon pink marks the header, the current selection and the main action, always with ink text. It never means good or bad. Rust is only for "check this number" and out-of-date data, always with an icon and words. In dark mode the header is a deep red-brown (#2d1a17) with salmon lettering, and salmon stays on selections. The page is plain white or near-black; only meal picks and the hall panels sit on a tint.

Gold, blue and purple belong to Yale's three lines, the groups of colleges that share a menu, and mean nothing else. Blue and purple are sampled from the dots on Yale's own hall logos; gold is a little deeper than Yale's, so it reads as orange. The colors are never labeled: the emblems and hall names beside them say which halls they mean. Nothing is written on them. They are set once, by `data-line` in `styles.css`.

## Typography

The "Yale" in the site name is Yale's official logo, sized to match the word beside it. Bowlby One is for "Menus", the meal name and the picks title, and nothing else. Figtree does the rest. Numbers use tabular figures and sit in fixed columns so they can be compared down the list.

## Layout

Three group columns from 960px up; below that, one group at a time with tabs. Dishes every hall in the group serves come first, then the ones only some serve, with the halls named.

## Drawings

Eighty flat cut-paper foods in `src/web/food-drawings.ts`, on a 48 by 48 grid, standing on a line at 42. They are one set because they share rules: no outlines, only the colors listed in that file, light from the top left so the darker shade is on the right, and the same blue crockery. Pizza, soup and other shared forms never show meat, because vegetarian versions use them too.

`src/shared/food-art.ts` picks a drawing from the dish's name, or from its station when the name says nothing. Form beats ingredient, so chicken soup is a soup. A dish tagged vegetarian is never drawn as meat or fish, nor a vegan one as egg or dairy.

In the header the drawings have a pale cut-paper edge, and the drawings' own pink is rosier than the header, so pink food stays visible on it. They stand in two staggered rows over the edge of the band, or in one row below 960px.

## Emblems

The fourteen colleges' official arms, from Yale Printing and Publishing Services, in `src/web/crests`. They always appear with the college's name nearby. They fade when the hall is closed or not serving, and the hours say so in words. Cafés have no arms and keep plain headings.

## Components

- Line panel: a plain strip in the line's color over a tinted panel with the halls' emblems and hours. On phones the strip is on the tab, which runs into the panel.
- Meal picks: one plate from each line, in the same order as the columns, under the same strip.
- Build steps: under a bowl in a pick and in its nutrition card, a plain box with a station on the left and what to take from it on the right. Dressing comes last. No amounts, because Yale doesn't publish any.
- Dish row: drawing, name, hall note, then calories, protein and fiber in columns. The whole row is the button.
- Nutrition card: the same card in a hover panel on desktop and a bottom sheet on phones.
- Number states: `280` published, `~280` AI estimate, `–` not published, `0` a real zero, icon plus words for doubtful numbers.

## Do's and Don'ts

- Do name halls in words. Emblems stand alone only in phone tabs, where the open tab's names are right below.
- Don't use drawings to say anything about allergens or diet. They are hidden from screen readers.
- Don't color nutrition values as good or bad.
- Do give the reason and end date when a hall is closed, if Yale does.
- Don't animate page load. Motion is 150 to 240ms and shows a state change. Header drawings pop in only after someone changes the meal or day.
