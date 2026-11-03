# Companion schedule interface, v0.9.2

## Install

Run backend/013_companion_taxonomy_tree.sql in the existing Supabase SQL Editor after 012. It replaces only the planning RPC validation and preserves saved planning records and versions. Do not reset the database. No AI worker or provider secrets change.

## Interface

Taxonomy directly reuses the personal schedule's Sr tree component. It includes the same expandable nodes, root colors, rename form, add-child inputs, archive buttons and relationship-category notes. Four exact root names and identities remain protected. Children can be nested up to eight levels; archive preserves historical activity links. Categories in the activity picker use matching color markers and nested paths. Server validation rejects missing/wrong-root parents, cycles and excessive depth.

Today has previous/next/today/date controls, compact colored activity rows, time badges, quick notes and a compact multi-field entry form. Multiple forms remain expanded across view changes. Duplication inserts directly below its source, resets completion evidence and opens the copy. Delete requests confirmation and removes the current activity; saved cloud versions remain in history. Explicit up/down controls support phones. Human timer, expenses and other unrelated personal controls are absent.

Activity notes, goal writing and reflections open modal rich editors using the existing pr-editor styling, reviewWritingToolbar, sanitizer and quote formatting. Selection and scroll are preserved during toolbar actions. Typing updates the per-account local planning draft. Save plan to cloud persists it; the editor does not silently claim cloud autosave. Account changes close and clear visible writing. Existing plain text is preserved when first opened.

Calendar retains the isolated inherited Calendar component. Separate companion and goal tabs remain. Main Today rows use an isolated adapter sharing styles and controls, not a second personal schedule database; execution and automatic replanning remain later work.

## Validation

Local database: owner isolation, RLS/direct access denial, revision conflicts, request replay, nested categories, cycle rejection, completion evidence and migration rerun. Desktop/phone-width browser: separate companion and goal tabs, retained local activity writing, rich quote roundtrip, adjacent duplication, taxonomy component and Calendar. These tests use local SQL and simulated network transport, not the live owner's private data or a physical iPhone.
