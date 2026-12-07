/** project_db (DB-patch tier) safety-gate tests — self-contained (no live DB needed:
 * the project-closed gate fires before any DB is opened). */

import test from 'node:test';
import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadSqlite } from '../server/db-patch.mjs';
import { projectDbTool } from '../server/tools/project_db.mjs';

test('rename_folder refuses without iConfirmProjectClosed', async () => {
  await assert.rejects(() => projectDbTool.handler({ action: 'rename_folder', args: { projectName: 'X', folder: 'a', newName: 'b' } }), /close the project/);
});

test('set_clip_marks refuses without iConfirmProjectClosed', async () => {
  await assert.rejects(() => projectDbTool.handler({ action: 'set_clip_marks', args: { projectName: 'X', clip: 'c', markIn: 0 } }), /close the project/);
});

test('set_folder_color refuses without iConfirmProjectClosed', async () => {
  await assert.rejects(
    () => projectDbTool.handler({ action: 'set_folder_color', args: { projectName: 'X', folder: 'a', color: 'FOLDER_COLOR_BLUE' } }),
    /close the project/,
  );
});

test('project_db unknown action throws', async () => {
  await assert.rejects(() => projectDbTool.handler({ action: 'nope', args: {} }), /Unknown project_db action/);
});

test('legacy folder updates preserve distinct snapshots in the configured output root', async (t) => {
  let Database;
  try { Database = loadSqlite(); } catch (error) { t.skip(error.message); return; }
  // The test uses a synthetic project and does not depend on host processes.
  const processCheck = t.mock.method(childProcess, 'spawnSync', () => ({ status: 0, stdout: '' }));
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'project-db-snapshots-'));
  const original = process.env.RESOLVE_ADVANCED_OUTPUT_DIR;
  process.env.RESOLVE_ADVANCED_OUTPUT_DIR = root;
  t.after(() => {
    if (original === undefined) delete process.env.RESOLVE_ADVANCED_OUTPUT_DIR;
    else process.env.RESOLVE_ADVANCED_OUTPUT_DIR = original;
    fs.rmSync(root, { recursive: true, force: true });
  });
  const projectDb = path.join(root, 'Project.db');
  const fixture = new Database(projectDb);
  try {
    fixture.exec("CREATE TABLE Sm2MpFolder(Name TEXT); INSERT INTO Sm2MpFolder VALUES ('Original')");
  } finally {
    fixture.close();
  }
  const change = (folder, newName) => projectDbTool.handler({
    action: 'rename_folder',
    args: { projectDb, folder, newName, iConfirmProjectClosed: true },
  });
  const first = await change('Original', 'First');
  const second = await change('First', 'Second');
  const canonicalRoot = fs.realpathSync(root);
  assert.equal(path.dirname(path.dirname(first.backup)), canonicalRoot);
  assert.equal(path.dirname(path.dirname(second.backup)), canonicalRoot);
  assert.notEqual(first.backup, second.backup);
  assert.equal(processCheck.mock.callCount(), 4);
  assert.equal(fs.existsSync(`${projectDb}.bak`), false);
  for (const [filename, expected] of [[first.backup, 'Original'], [second.backup, 'First']]) {
    const snapshot = new Database(filename, { readonly: true });
    try { assert.equal(snapshot.prepare('SELECT Name FROM Sm2MpFolder').get().Name, expected); }
    finally { snapshot.close(); }
  }
});
