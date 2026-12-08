// Hand-written (kept in prj/): REST API of user_draft.
//
// user_draft has x-generate.test: false (json_schema.yaml) because its layout is edited by the
// board, a custom component the generated tests cannot drive. Sections 1-10 and N follow the
// generated API spec, so the entity keeps the same coverage, including the security-cell
// markers; section L covers what the layout does on save (lib/puzzle/board_sync.ts,
// lib/user_draft/service_validation_custom.ts). Data: prj/cypress/support/user_draft_fixtures.ts.
import { TEST_API_KEY, TEST_CREDENTIALS } from '../../support/test-credentials';

const API_BASE = '/api/user_draft';

// FK Permission / Cross-org Test Coverage: 7.3(PUT denied)=yes, 7.4(DELETE denied)=yes, 7.5(export denied)=yes, 7.6(import denied)=no(import_eligible=false), G3(cross-org isolation)=no(should_filter_by_org=false)

describe('API: User Draft', () => {
  beforeEach(() => {
    cy.task('db:reset');
    cy.task('db:seed');
    cy.task('db:grantAllPermissions');
    // Not covered by db:grantAllPermissions: see prj/cypress/support/user_draft_fixtures.ts.
    cy.task('db:grantUserDraftPermission');
    Cypress.session.clearAllSavedSessions();
  });

  describe('GET /api/user_draft', () => {
    it('1.1 returns empty page when no items', () => {
      cy.request({ url: API_BASE, headers: { 'X-API-Key': TEST_API_KEY } })
        .then((res) => {
          expect(res.status).to.eq(200);
          expect(res.body.rows).to.deep.eq([]);
          expect(res.body.total).to.eq(0);
          expect(res.body.page).to.eq(0);
          expect(res.body.pageSize).to.be.a('number');
        });
    });

    it('1.2 returns page with items', () => {
      cy.task('db:populateUserDraft', 1);
      cy.request({ url: API_BASE, headers: { 'X-API-Key': TEST_API_KEY } })
        .then((res) => {
          expect(res.status).to.eq(200);
          expect(res.body.rows).to.have.length(1);
          expect(res.body.total).to.eq(1);
        });
    });
  });

  describe('GET /api/user_draft/:id', () => {
    it('2.1 returns item detail by id', () => {
      cy.task<any[]>('db:populateUserDraft', 1).then((records) => {
        cy.request({ url: `${API_BASE}/${records[0].id}`, headers: { 'X-API-Key': TEST_API_KEY } })
          .then((res) => {
            expect(res.status).to.eq(200);
            expect(res.body.id).to.eq(records[0].id);
          });
      });
    });

    it('2.2 returns 404 for non-existent id', () => {
      cy.request({ url: `${API_BASE}/non-existent-id`, headers: { 'X-API-Key': TEST_API_KEY }, failOnStatusCode: false })
        .then((res) => {
          expect(res.status).to.eq(404);
        });
    });
  });

  describe('POST /api/user_draft', () => {
    it('3.1 creates with required fields, verified by GET', () => {
      cy.task<any>('db:populateUserDraftDependencies').then((deps) => {
        cy.request({
          method: 'POST',
          url: API_BASE,
          headers: { 'X-API-Key': TEST_API_KEY },
          body: {
            stage_id: deps.stage.id,
          },
        }).then((res) => {
          expect(res.status).to.eq(201);
          cy.request({ url: `${API_BASE}/${res.body.id}`, headers: { 'X-API-Key': TEST_API_KEY } })
            .then((getRes) => {
              expect(getRes.status).to.eq(200);
              expect(getRes.body.stage.id).to.eq(deps.stage.id);
            });
        });
      });
    });

    it('5.1 fails when a required field is missing', () => {
      cy.task<any>('db:populateUserDraftDependencies').then((_deps) => {
        cy.request({
          method: 'POST',
          url: API_BASE,
          headers: { 'X-API-Key': TEST_API_KEY },
          body: {
          },
          failOnStatusCode: false,
        }).then((res) => {
          expect(res.status).to.be.gte(400);
        });
      });
    });
  });

  describe('PUT /api/user_draft/:id', () => {
    it('4.1 updates, verified by GET', () => {
      cy.task<any>('db:populateUserDraftDependencies').then((deps) => {
        cy.task<any[]>('db:populateUserDraft', 1).then((records) => {
          cy.request({
            method: 'PUT',
            url: `${API_BASE}/${records[0].id}`,
            headers: { 'X-API-Key': TEST_API_KEY },
            body: {
              stage_id: deps.stage2.id,
              layout: records[0].layout,
              board_id: records[0].board_id,
            },
          }).then((res) => {
            expect(res.status).to.eq(200);
            cy.request({ url: `${API_BASE}/${records[0].id}`, headers: { 'X-API-Key': TEST_API_KEY } })
              .then((getRes) => {
                expect(getRes.status).to.eq(200);
                expect(getRes.body.stage.id).to.eq(deps.stage2.id);
                expect(getRes.body.board_id, 'board_id must not change after PUT').to.eq(records[0].board_id);
              });
          });
        });
      });
    });
  });

  describe('DELETE /api/user_draft/:id', () => {
    it('4.2 deletes item, verified by GET returning 4xx', () => {
      cy.task<any[]>('db:populateUserDraft', 1).then((records) => {
        cy.request({
          method: 'DELETE',
          url: `${API_BASE}/${records[0].id}`,
          headers: { 'X-API-Key': TEST_API_KEY },
        }).then((res) => {
          expect(res.status).to.eq(204);
          cy.request({ url: `${API_BASE}/${records[0].id}`, headers: { 'X-API-Key': TEST_API_KEY }, failOnStatusCode: false })
            .then((getRes) => {
              expect(getRes.status).to.be.gte(400);
            });
        });
      });
    });
  });

  // -------------------------------------------------------------------------
  // Bulk operations
  // -------------------------------------------------------------------------

  describe('POST /api/user_draft/bulk', () => {
    it('8.1 bulk creates — all succeed, summary reflects counts', () => {
      cy.task<any>('db:populateUserDraftDependencies').then((deps) => {
        cy.request({
          method: 'POST',
          url: `${API_BASE}/bulk`,
          headers: { 'X-API-Key': TEST_API_KEY },
          body: [
            {
              stage_id: deps.stage.id,
            },
          ],
        }).then((res) => {
          expect(res.status).to.eq(207);
          expect(res.body.summary.total).to.eq(1);
          expect(res.body.summary.succeeded).to.eq(1);
          expect(res.body.summary.failed).to.eq(0);
          expect(res.body.results[0].success).to.be.true;
          expect(res.body.results[0].data.id).to.exist;
        });
      });
    });

    it('8.2 bulk creates — partial failure when a required field is missing', () => {
      cy.task<any>('db:populateUserDraftDependencies').then((deps) => {
        cy.request({
          method: 'POST',
          url: `${API_BASE}/bulk`,
          headers: { 'X-API-Key': TEST_API_KEY },
          body: [
            {
              stage_id: deps.stage.id,
            },
            {
            },
          ],
        }).then((res) => {
          expect(res.status).to.eq(207);
          expect(res.body.summary.total).to.eq(2);
          expect(res.body.summary.succeeded).to.eq(1);
          expect(res.body.summary.failed).to.eq(1);
          expect(res.body.results[0].success).to.be.true;
          expect(res.body.results[1].success).to.be.false;
          expect(res.body.results[1].error).to.be.a('string');
        });
      });
    });
  });

  describe('PUT /api/user_draft/bulk', () => {
    it('9.1 bulk updates — all succeed, summary reflects counts', () => {
      cy.task<any>('db:populateUserDraftDependencies').then((deps) => {
        cy.task<any[]>('db:populateUserDraft', 1).then((records) => {
          cy.request({
            method: 'PUT',
            url: `${API_BASE}/bulk`,
            headers: { 'X-API-Key': TEST_API_KEY },
            body: [
              {
                id: records[0].id,
                stage_id: deps.stage2.id,
                layout: records[0].layout,
                board_id: records[0].board_id,
              },
            ],
          }).then((res) => {
            expect(res.status).to.eq(207);
            expect(res.body.summary.total).to.eq(1);
            expect(res.body.summary.succeeded).to.eq(1);
            expect(res.body.summary.failed).to.eq(0);
            expect(res.body.results[0].success).to.be.true;
          });
        });
      });
    });

    it('9.2 bulk updates — partial failure for non-existent id', () => {
      cy.task<any>('db:populateUserDraftDependencies').then((deps) => {
        cy.task<any[]>('db:populateUserDraft', 1).then((records) => {
          cy.request({
            method: 'PUT',
            url: `${API_BASE}/bulk`,
            headers: { 'X-API-Key': TEST_API_KEY },
            body: [
              {
                id: records[0].id,
                stage_id: deps.stage2.id,
                layout: records[0].layout,
                board_id: records[0].board_id,
              },
              { id: 'non-existent-id' },
            ],
          }).then((res) => {
            expect(res.status).to.eq(207);
            expect(res.body.summary.total).to.eq(2);
            expect(res.body.summary.succeeded).to.eq(1);
            expect(res.body.summary.failed).to.eq(1);
            expect(res.body.results[1].success).to.be.false;
          });
        });
      });
    });
  });

  describe('DELETE /api/user_draft/bulk', () => {
    it('10.1 bulk deletes — all succeed, items are gone', () => {
      cy.task<any[]>('db:populateUserDraft', 1).then((records) => {
        cy.request({
          method: 'DELETE',
          url: `${API_BASE}/bulk`,
          headers: { 'X-API-Key': TEST_API_KEY },
          body: [{ id: records[0].id }],
        }).then((res) => {
          expect(res.status).to.eq(207);
          expect(res.body.summary.succeeded).to.eq(1);
          expect(res.body.summary.failed).to.eq(0);
          cy.request({
            url: `${API_BASE}/${records[0].id}`,
            headers: { 'X-API-Key': TEST_API_KEY },
            failOnStatusCode: false,
          }).then((getRes) => {
            expect(getRes.status).to.be.gte(400);
          });
        });
      });
    });

    it('10.2 bulk deletes — partial failure for non-existent id', () => {
      cy.task<any[]>('db:populateUserDraft', 1).then((records) => {
        cy.request({
          method: 'DELETE',
          url: `${API_BASE}/bulk`,
          headers: { 'X-API-Key': TEST_API_KEY },
          body: [{ id: records[0].id }, { id: 'non-existent-id' }],
        }).then((res) => {
          expect(res.status).to.eq(207);
          expect(res.body.summary.total).to.eq(2);
          expect(res.body.summary.succeeded).to.eq(1);
          expect(res.body.summary.failed).to.eq(1);
          expect(res.body.results[0].success).to.be.true;
          expect(res.body.results[1].success).to.be.false;
        });
      });
    });
  });


  describe('Readonly field preservation (PUT /api/user_draft/:id)', () => {
    it('4.3 should preserve readonly field values (board_id) after editing other fields', () => {
      cy.task<any[]>('db:populateUserDraft', 1).then((records) => {
        const original = records[0];
        cy.request({
          method: 'PUT',
          url: `${API_BASE}/${original.id}`,
          headers: { 'X-API-Key': TEST_API_KEY },
          body: {
            stage_id: original.stage_id,
            layout: original.layout,
          },
        }).then((res) => {
          expect(res.status).to.eq(200);
          cy.request({ url: `${API_BASE}/${original.id}`, headers: { 'X-API-Key': TEST_API_KEY } })
            .then((getRes) => {
              expect(getRes.status).to.eq(200);
              expect(getRes.body.board_id, 'board_id must not be overwritten by PUT').to.eq(original.board_id);
            });
        });
      });
    });
  });


  // cmd_516 Option B: searchStageOptions()/
  // getAvailable...() now degrade gracefully (empty + permissionDenied flag)
  // instead of throwing when the caller lacks read on stage —
  // see docs/knowledge/fk-read-permission-graceful-degradation.md. This regression-
  // tests the most dangerous failure mode: a PUT that omits the FK field entirely
  // (exactly what the UI now sends when that field renders disabled) must leave
  // the existing stage_id value untouched, never null it out.
  describe('FK read-permission graceful degradation (PUT /api/user_draft/:id)', () => {
    it('4.4 preserves stage_id when the acting user cannot read stage and omits it from the PUT body', () => {
      cy.task<any[]>('db:populateUserDraft', 1).then((records) => {
        const original = records[0];
        // Full CRUD on user_draft itself, but no permission row at all on
        // stage — defaults to deny (getModelPermissions:
        // "no rows = deny all"), reproducing the exact actor the UI's
        // AppFieldRelation permissionDenied branch is for.
        cy.task<string>('db:createApiUserWithPermission', {
          entityName: 'user_draft',
          flags: { create: true, read: true, update: true, delete: true },
          label: 'fk_read_denied',
        }).then((restrictedKey) => {
          cy.request({
            method: 'PUT',
            url: `${API_BASE}/${original.id}`,
            headers: { 'X-API-Key': restrictedKey },
            body: {
            layout: original.layout,
            board_id: original.board_id,
            },
          }).then((res) => {
            expect(res.status).to.eq(200);
            cy.request({ url: `${API_BASE}/${original.id}`, headers: { 'X-API-Key': restrictedKey } })
              .then((getRes) => {
                expect(getRes.status).to.eq(200);
                expect(
                  getRes.body.stage?.id,
                  'stage_id must not be nulled out by a PUT that omits it',
                ).to.eq(original.stage_id);
              });
          });
        });
      });
    });

    // cmd_648: pure-API counterpart of the UI regression spec
    // (fk_read_permission_graceful_degradation.cy.ts, now under
    // cypress/e2e/ui/ since it drives the browser rather than the API) —
    // proves via X-API-Key alone that GET (list and detail) never crashes
    // for an actor who can read user_draft but not stage;
    // it simply returns 200 with whatever the FK relation resolves to.
    it('4.5 returns 200 for GET (list and detail) when the acting user cannot read stage', () => {
      cy.task<any[]>('db:populateUserDraft', 1).then((records) => {
        const original = records[0];
        cy.task<string>('db:createApiUserWithPermission', {
          entityName: 'user_draft',
          flags: { create: true, read: true, update: true, delete: true },
          label: 'fk_read_denied_get',
        }).then((restrictedKey) => {
          cy.request({ url: API_BASE, headers: { 'X-API-Key': restrictedKey } })
            .then((listRes) => {
              expect(listRes.status).to.eq(200);
            });
          cy.request({ url: `${API_BASE}/${original.id}`, headers: { 'X-API-Key': restrictedKey } })
            .then((getRes) => {
              expect(getRes.status).to.eq(200);
            });
        });
      });
    });
  });

  describe('L. Layout on save', () => {
    // A new draft starts from the stage's pre-placed board, whatever layout it was sent with.
    const expectStartingBoard = (layoutFor: (deps: any) => string) => {
      cy.task<any>('db:populateUserDraftDependencies').then((deps) => {
        cy.request({
          method: 'POST',
          url: API_BASE,
          headers: { 'X-API-Key': TEST_API_KEY },
          body: { stage_id: deps.stage.id, layout: layoutFor(deps) },
        }).then((res) => {
          expect(res.status).to.eq(201);
          cy.task<any>('db:readUserDraftBoard', res.body.id).then((saved) => {
            expect(saved.layout).to.deep.eq({
              stageId: deps.stage.id,
              nodes: [{ key: 'src', partTypeId: deps.source.id, col: 0, row: 0, locked: true }],
              edges: [],
            });
            expect(saved.board.kind).to.eq('draft');
            expect(saved.nodes).to.deep.eq([{ name: 'src', part_type_id: deps.source.id, col: 0, row: 0, locked: true }]);
          });
        });
      });
    };

    it('L1.1 an empty layout ({}, the form\'s default) becomes the stage\'s starting board', () => {
      expectStartingBoard(() => '{}');
    });

    it('L1.2 text that is not a layout becomes the stage\'s starting board', () => {
      expectStartingBoard(() => 'not a layout');
    });

    it('L1.3 a layout for another stage becomes this stage\'s starting board', () => {
      expectStartingBoard((deps) => JSON.stringify({ stageId: deps.stage2.id, nodes: [], edges: [] }));
    });

    it('L2 a layout for the draft\'s stage is saved and written to its board', () => {
      cy.task<any>('db:populateUserDraftDependencies').then((deps) => {
        const layout = {
          stageId: deps.stage.id,
          nodes: [
            { key: 'src', partTypeId: deps.source.id, col: 0, row: 0, locked: true },
            { key: 'test-server-1', partTypeId: deps.server.id, col: 1, row: 0 },
          ],
          edges: [],
        };
        cy.request({
          method: 'POST',
          url: API_BASE,
          headers: { 'X-API-Key': TEST_API_KEY },
          body: { stage_id: deps.stage.id, layout: JSON.stringify(layout) },
        }).then((res) => {
          expect(res.status).to.eq(201);
          cy.task<any>('db:readUserDraftBoard', res.body.id).then((saved) => {
            expect(saved.layout).to.deep.eq(layout);
            expect(saved.nodes.map((n: any) => [n.name, n.col, n.row])).to.deep.eq([['src', 0, 0], ['test-server-1', 1, 0]]);
          });
        });
      });
    });

    it('L3 rejects a layout that breaks the stage\'s placement rules and stores nothing', () => {
      cy.task<any>('db:populateUserDraftDependencies').then((deps) => {
        const outOfGrid = {
          stageId: deps.stage.id,
          nodes: [
            { key: 'src', partTypeId: deps.source.id, col: 0, row: 0, locked: true },
            { key: 'test-server-1', partTypeId: deps.server.id, col: 9, row: 9 },
          ],
          edges: [],
        };
        cy.request({
          method: 'POST',
          url: API_BASE,
          headers: { 'X-API-Key': TEST_API_KEY },
          body: { stage_id: deps.stage.id, layout: JSON.stringify(outOfGrid) },
          failOnStatusCode: false,
        }).then((res) => {
          expect(res.status).to.be.gte(400).and.lt(500);
        });
        cy.request({ url: API_BASE, headers: { 'X-API-Key': TEST_API_KEY } }).its('body.total').should('eq', 0);
      });
    });

    it('L4 moving a draft to another stage starts its board over from that stage, on the same board', () => {
      cy.task<any>('db:populateUserDraftDependencies').then((deps) => {
        cy.task<any[]>('db:populateUserDraft', 1).then((records) => {
          cy.request({
            method: 'PUT',
            url: `${API_BASE}/${records[0].id}`,
            headers: { 'X-API-Key': TEST_API_KEY },
            body: { stage_id: deps.stage2.id, layout: records[0].layout },
          }).then((res) => {
            expect(res.status).to.eq(200);
            cy.task<any>('db:readUserDraftBoard', records[0].id).then((saved) => {
              expect(saved.layout.stageId).to.eq(deps.stage2.id);
              expect(saved.board.id, 'the draft keeps its board').to.eq(records[0].board_id);
              expect(saved.nodes).to.have.length(1);
            });
          });
        });
      });
    });
  });

  describe('Authentication errors', () => {
    it('6.1 returns 401 without API key', () => {
      cy.request({ url: API_BASE, failOnStatusCode: false })
        .then((res) => {
          expect(res.status).to.eq(401);
        });
    });

    it('6.2 returns 401 with invalid API key', () => {
      cy.request({ url: API_BASE, headers: { 'X-API-Key': 'invalid_key' }, failOnStatusCode: false })
        .then((res) => {
          expect(res.status).to.eq(401);
        });
    });
  });

  describe('Permission errors', () => {
    it('7.1 returns 403 for GET list when permission denied', () => {
      // security-cell: entity=user_draft operation=list case=permission_denied
      cy.task<string>('db:createLimitedApiUser', 'user_draft').then((limitedKey) => {
        cy.request({ url: API_BASE, headers: { 'X-API-Key': limitedKey }, failOnStatusCode: false })
          .then((res) => {
            expect(res.status).to.eq(403);
          });
      });
    });

    it('7.2 returns 403 for POST when permission denied', () => {
      // security-cell: entity=user_draft operation=create case=permission_denied
      cy.task<any>('db:populateUserDraftDependencies').then((deps) => {
        cy.task<string>('db:createLimitedApiUser', 'user_draft').then((limitedKey) => {
          cy.request({
            method: 'POST',
            url: API_BASE,
            headers: { 'X-API-Key': limitedKey },
            body: {
              stage_id: deps.stage.id,
            },
            failOnStatusCode: false,
          }).then((res) => {
            expect(res.status).to.eq(403);
          });
        });
      });
    });

    it('7.3 returns 403 for PUT when permission denied and writes nothing', () => {
      // security-cell: entity=user_draft operation=update case=permission_denied
      cy.task<any>('db:populateUserDraft', 1).then((records) => {
        cy.request({ url: `${API_BASE}/${records[0].id}`, headers: { 'X-API-Key': TEST_API_KEY } }).then((before) => {
          cy.task<string>('db:createLimitedApiUser', 'user_draft').then((limitedKey) => {
            cy.request({
              method: 'PUT',
              url: `${API_BASE}/${records[0].id}`,
              headers: { 'X-API-Key': limitedKey },
              body: {},
              failOnStatusCode: false,
            }).then((res) => {
              expect(res.status).to.eq(403);
            });
            // Re-read: the record is unchanged.
            cy.request({ url: `${API_BASE}/${records[0].id}`, headers: { 'X-API-Key': TEST_API_KEY } }).then((after) => {
              expect(after.body).to.deep.eq(before.body);
            });
          });
        });
      });
    });

    it('7.4 returns 403 for DELETE when permission denied and keeps the record', () => {
      // security-cell: entity=user_draft operation=delete case=permission_denied
      cy.task<any>('db:populateUserDraft', 1).then((records) => {
        cy.task<string>('db:createLimitedApiUser', 'user_draft').then((limitedKey) => {
          cy.request({
            method: 'DELETE',
            url: `${API_BASE}/${records[0].id}`,
            headers: { 'X-API-Key': limitedKey },
            failOnStatusCode: false,
          }).then((res) => {
            expect(res.status).to.eq(403);
          });
          // Re-read: the record still exists.
          cy.request({ url: `${API_BASE}/${records[0].id}`, headers: { 'X-API-Key': TEST_API_KEY } }).its('status').should('eq', 200);
        });
      });
    });

    // cmd_658: export now resolves the actor via resolveActorId() (cmd_648
    // dual-auth), which reads X-API-Key the same as every other route below —
    // this used to require a SESSION-loginable actor (cy.login) because the
    // route read getSessionUserId() exclusively; that exclusivity is gone.
    it('7.5 returns 403 for GET export when permission denied', () => {
      // security-cell: entity=user_draft operation=export case=permission_denied
      cy.task<string>('db:createLimitedApiUser', 'user_draft').then((limitedKey) => {
        cy.request({
          url: `${API_BASE}/export`,
          headers: { 'X-API-Key': limitedKey },
          failOnStatusCode: false,
        }).then((res) => {
          expect(res.status).to.eq(403);
        });
      });
    });

    it('7.7 returns 403 for GET detail when permission denied', () => {
      // security-cell: entity=user_draft operation=detail case=permission_denied
      cy.task<any>('db:populateUserDraft', 1).then((records) => {
        cy.task<string>('db:createLimitedApiUser', 'user_draft').then((limitedKey) => {
          cy.request({
            url: `${API_BASE}/${records[0].id}`,
            headers: { 'X-API-Key': limitedKey },
            failOnStatusCode: false,
          }).then((res) => {
            expect(res.status).to.eq(403);
          });
        });
      });
    });

    it('7.8 returns 403 for bulk POST when permission denied and creates nothing', () => {
      // security-cell: entity=user_draft operation=bulk_create case=permission_denied
      cy.task<any>('db:populateUserDraftDependencies').then((deps) => {
      // Baseline is read after the dependencies and the limited user exist: creating either can add rows of this entity (permission, role).
        cy.task<string>('db:createLimitedApiUser', 'user_draft').then((limitedKey) => {
cy.request({ url: API_BASE, headers: { 'X-API-Key': TEST_API_KEY } }).its('body.total').then((totalBefore) => {
          cy.request({
            method: 'POST',
            url: `${API_BASE}/bulk`,
            headers: { 'X-API-Key': limitedKey },
            body: [{
              stage_id: deps.stage.id,
            }],
            failOnStatusCode: false,
          }).then((res) => {
            expect(res.status).to.eq(403);
          });
          // Re-read: nothing was created.
          cy.request({ url: API_BASE, headers: { 'X-API-Key': TEST_API_KEY } }).then((after) => {
            expect(after.body.total).to.eq(totalBefore);
          });
        });
      });
      });
    });

    it('7.9 returns 403 for bulk PUT when permission denied and writes nothing', () => {
      // security-cell: entity=user_draft operation=bulk_update case=permission_denied
      cy.task<any>('db:populateUserDraft', 2).then((records) => {
        cy.request({ url: `${API_BASE}/${records[0].id}`, headers: { 'X-API-Key': TEST_API_KEY } }).then((before0) => {
        cy.request({ url: `${API_BASE}/${records[1].id}`, headers: { 'X-API-Key': TEST_API_KEY } }).then((before1) => {
          cy.task<string>('db:createLimitedApiUser', 'user_draft').then((limitedKey) => {
            cy.request({
              method: 'PUT',
              url: `${API_BASE}/bulk`,
              headers: { 'X-API-Key': limitedKey },
              body: [{ id: records[0].id }, { id: records[1].id }],
              failOnStatusCode: false,
            }).then((res) => {
              expect(res.status).to.eq(403);
            });
            // Re-read every row of the bulk request: none changed.
            cy.request({ url: `${API_BASE}/${records[0].id}`, headers: { 'X-API-Key': TEST_API_KEY } }).then((after) => {
              expect(after.body).to.deep.eq(before0.body);
            });
            cy.request({ url: `${API_BASE}/${records[1].id}`, headers: { 'X-API-Key': TEST_API_KEY } }).then((after) => {
              expect(after.body).to.deep.eq(before1.body);
            });
          });
        });
        });
      });
    });

    it('7.10 returns 403 for bulk DELETE when permission denied and deletes nothing', () => {
      // security-cell: entity=user_draft operation=bulk_delete case=permission_denied
      cy.task<any>('db:populateUserDraft', 2).then((records) => {
        cy.task<string>('db:createLimitedApiUser', 'user_draft').then((limitedKey) => {
          cy.request({
            method: 'DELETE',
            url: `${API_BASE}/bulk`,
            headers: { 'X-API-Key': limitedKey },
            body: [{ id: records[0].id }, { id: records[1].id }],
            failOnStatusCode: false,
          }).then((res) => {
            expect(res.status).to.eq(403);
          });
          // Re-read every row of the bulk request: all still exist.
          cy.request({ url: `${API_BASE}/${records[0].id}`, headers: { 'X-API-Key': TEST_API_KEY } }).its('status').should('eq', 200);
          cy.request({ url: `${API_BASE}/${records[1].id}`, headers: { 'X-API-Key': TEST_API_KEY } }).its('status').should('eq', 200);
        });
      });
    });

    it('7.11 returns 403 for GET options when permission denied', () => {
      // security-cell: entity=user_draft operation=options case=permission_denied
      cy.task<string>('db:createLimitedApiUser', 'user_draft').then((limitedKey) => {
        cy.request({
          url: `${API_BASE}/options`,
          headers: { 'X-API-Key': limitedKey },
          failOnStatusCode: false,
        }).then((res) => {
          expect(res.status).to.eq(403);
        });
      });
    });
  });

  describe('GET /api/user_draft/export', () => {
    it('N1 returns 200 CSV with attachment disposition', () => {
      cy.request({ url: `/api/user_draft/export`, headers: { 'X-API-Key': TEST_API_KEY } })
        .then((res) => {
          expect(res.status).to.eq(200);
          expect(res.headers['content-type']).to.include('text/csv');
          expect(res.headers['content-disposition']).to.include('attachment');
        });
    });

    it('N2 CSV header row does not include an id column', () => {
      cy.task('db:populateUserDraft', 1);
      cy.request({ url: `/api/user_draft/export`, headers: { 'X-API-Key': TEST_API_KEY } })
        .then((res) => {
          const headerLine = (res.body as string).replace(/^\uFEFF/, '').split('\r\n')[0];
          const headers = headerLine.split(',');
          expect(headers).to.not.include('id');
        });
    });

    it('N5 CSV header does not include system fields (timestamps/audit/tenant refs)', () => {
      cy.task('db:populateUserDraft', 1);
      cy.request({ url: `/api/user_draft/export`, headers: { 'X-API-Key': TEST_API_KEY } })
        .then((res) => {
          const headerLine = (res.body as string).replace(/^\uFEFF/, '').split('\r\n')[0];
          const headers = headerLine.split(',');
          expect(headers).to.not.include('id');
          expect(headers).to.not.include('created_at');
          expect(headers).to.not.include('updated_at');
          expect(headers).to.not.include('creator_id');
          expect(headers).to.not.include('updater_id');
          expect(headers).to.not.include('organization_id');
        });
    });

    it('N6 CSV export headers match the view-field allowlist exactly', () => {
      cy.task('db:populateUserDraft', 1);
      cy.request({ url: `/api/user_draft/export`, headers: { 'X-API-Key': TEST_API_KEY } })
        .then((res) => {
          const headerLine = (res.body as string).replace(/^\uFEFF/, '').split('\r\n')[0];
          const headers = headerLine.split(',');
          // Positive: expected allowlist columns
          expect(headers).to.include('layout');
          expect(headers).to.include('board_id');
          expect(headers).to.include('stage_code');
          // Negative: system columns must not appear
          expect(headers).to.not.include('id');
          expect(headers).to.not.include('creator_id');
          expect(headers).to.not.include('updater_id');
          expect(headers).to.not.include('organization_id');
          expect(headers).to.not.include('tenant_id');
        });
    });

    // cmd_658: N1-N13 above prove the X-API-Key path (cmd_648 dual-auth).
    // This is the one deliberate session-cookie test for this route family —
    // resolveActorId()/requireDualAuth() (lib/api-auth.ts) is shared by every
    // dual-auth route, so proving the session branch here once is sufficient;
    // it is not re-proven per route. Do not delete this without also removing
    // the last session-cookie coverage for dual-auth routes (see docs/knowledge
    // on the API-test/UI-test boundary, cmd_658).
    // dual-auth-session-canary: the cy.login() below is the machine-checked
    // exemption (code_generator/check_generated.py rule test:unexplained-login)
    // — do not copy this pattern elsewhere without the same justification.
    it('N14 also authenticates via a NextAuth session cookie (dual-auth)', () => {
      Cypress.session.clearAllSavedSessions();
      cy.login(TEST_CREDENTIALS.email, TEST_CREDENTIALS.password);
      cy.request({ url: `/api/user_draft/export` }).then((res) => {
        expect(res.status).to.eq(200);
      });
    });
  });
});
