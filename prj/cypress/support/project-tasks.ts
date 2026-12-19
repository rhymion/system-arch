// Hand-written Cypress tasks of this project (kept in prj/). prj:sync copies this file to
// cypress/support/project-tasks.ts, and cypress.config.ts registers what getProjectTasks()
// returns next to the generated tasks.

import {
  populateBoardLayoutDependencies, populateDrillLayoutData, populateDrillLayoutDependencies, readBoardLayout, readDrillBoard,
} from './drill_fixtures';
import { createPlayerApiUser, populateClearStage, populateProgress, readProgress } from './progress_fixtures';

export function getProjectTasks(): Record<string, (...args: any[]) => any> {
  return {
    // Data for the drill layout specs (cypress/e2e/{,api/}drill_layout.cy.ts): stages the board can
    // load, and drills saved the way the save hook leaves them. See ./drill_fixtures.ts.
    async 'db:populateDrillLayoutDependencies'() {
      return await populateDrillLayoutDependencies();
    },
    async 'db:populateDrillLayout'(length: number) {
      return await populateDrillLayoutData(length);
    },
    async 'db:readDrillBoard'(drillId: string) {
      return await readDrillBoard(drillId);
    },
    // Data for the pre-placed board specs (cypress/e2e/{,api/}board_layout.cy.ts).
    async 'db:populateBoardLayoutDependencies'(withEvent?: boolean) {
      return await populateBoardLayoutDependencies(Boolean(withEvent));
    },
    async 'db:readBoardLayout'(boardId: string) {
      return await readBoardLayout(boardId);
    },
    // Data for the clear record specs (cypress/e2e/{,api/}progress_clear.cy.ts). See ./progress_fixtures.ts.
    async 'db:populateClearStage'() {
      return await populateClearStage();
    },
    async 'db:createPlayerApiUser'(label: string) {
      return await createPlayerApiUser(label);
    },
    async 'db:readProgress'(stageId: string) {
      return await readProgress(stageId);
    },
    async 'db:populateProgress'({ stageId, data }: { stageId: string; data: Record<string, unknown> }) {
      return await populateProgress(stageId, data);
    },
  };
}
