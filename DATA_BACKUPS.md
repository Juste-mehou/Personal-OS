# Local data and backup restore (v0.8.10)

Data & migration now centers on Download local data and Upload backup. Select a ZIP/JSON, review validation, then Open imported workspace. The app requests a current safety backup before activation. Check Downloads; a browser cannot confirm the file reached disk. Invalid files and duplicate imports remain blocked. Revision checks and separate-workspace imports are retained. The old workspace and its sync queue are preserved.

Recovery JSON, persistent storage, update backup tools and saved workspace switching are under Advanced. Cloud sync keeps connection/sign-in and Sync now; Sign out is under Account. Initial cloud upload is labeled Enable cloud sync for this copy and explicitly creates a new cloud workspace. It does not overwrite the old cloud workspace, and other devices must select the same new cloud workspace.

A 1,000-record pause is unchanged. Downloading does not acknowledge pending changes. No data, queues or cloud histories are cleared by this update. No SQL or worker deployment required.

Validation: migration and database sync suites passed. Desktop and phone viewport tests cover download, valid restore, automatic safety download, preserved previous workspace, no inherited cloud link, duplicate protection and retained app workspaces. No physical iPhone test or live private backup/cloud test was performed.
