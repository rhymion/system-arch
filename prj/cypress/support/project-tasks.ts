// Hand-written Cypress tasks of this project (kept in prj/). prj:sync copies this file to
// cypress/support/project-tasks.ts, and cypress.config.ts registers what getProjectTasks()
// returns next to the generated tasks.

import {
  grantUserDraftPermission,
  populateUserDraftData,
  populateUserDraftDependencies,
  readUserDraftBoard,
} from './user_draft_fixtures';

export function getProjectTasks(): Record<string, (...args: any[]) => any> {
  return {
    // user_draft: x-generate.test is false (its layout is a board the generated tests cannot
    // drive), so its specs and their data are hand-written. See ./user_draft_fixtures.ts.
    async 'db:grantUserDraftPermission'() {
      return await grantUserDraftPermission();
    },
    async 'db:populateUserDraftDependencies'() {
      return await populateUserDraftDependencies();
    },
    async 'db:populateUserDraft'(length: number) {
      return await populateUserDraftData(length);
    },
    async 'db:readUserDraftBoard'(draftId: string) {
      return await readUserDraftBoard(draftId);
    },
  };
}
