# Companion workspaces, v0.9.1

Each companion opens once by ID in its own workspace tab. Companions launcher opens a hover/click menu, with a new-companion action. Goals & reflections opens a separate companion-specific tab. Today, Calendar and Taxonomy are the schedule navigation. Previous tools are under Other tools. No new SQL or worker changes are required after migration 012.

Calendar directly reuses the inherited Calendar component. Its color preference is local component state; personal goals and relationship writings are excluded, personal goal writes are denied, and travel controls are omitted. It receives only this companion's activity projection and taxonomy. Date selection and Open day follow the existing Calendar interaction.

Schedule styling reuses the 680px canvas, font variables, compact controls and spacing. The initial manual activity form remains a companion-specific adapter, not yet the exact inherited daily entry component. Its current quick/long notes are plain text. This distinction remains pending visual parity work.

Goals and activity views retain separate local drafts. Server revision checks prevent a stale view from overwriting changes saved in another view/device. Save and reload cloud plan as needed; download drafts before reconciling conflicting versions. Automatic merging of separate forms is not implemented.

Validation: actual local PostgreSQL-backed browser test covers two companion tabs, separate goals tab, preserved activity draft, shared Calendar and no travel control at desktop/phone widths. Existing backend remains unchanged. No claim of physical iPhone testing.
