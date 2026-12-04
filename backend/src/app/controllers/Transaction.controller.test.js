"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const transactionService = require("../services/Transaction.service");
const { getFinancialSummary, searchTrasctions } = require("./Transaction.controller");

const createResponse = () => ({
  statusCode: null,
  body: null,
  status(statusCode) {
    this.statusCode = statusCode;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
});

test("financial summary controller requires authentication and returns aggregate totals", async () => {
  const originalGetFinancialSummary = transactionService.getFinancialSummary;
  const calls = [];
  transactionService.getFinancialSummary = async (userId) => {
    calls.push(userId);
    return {
      error: null,
      data: { income: 100, expense: 25, investment: 10, balance: 65 },
    };
  };

  try {
    const unauthenticatedResponse = createResponse();
    await getFinancialSummary({ user: null }, unauthenticatedResponse);
    assert.equal(unauthenticatedResponse.statusCode, 401);
    assert.equal(calls.length, 0);

    const response = createResponse();
    await getFinancialSummary({ user: { id: 7 } }, response);
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.body, {
      error: false,
      data: { income: 100, expense: 25, investment: 10, balance: 65 },
    });
    assert.deepEqual(calls, [7]);
  } finally {
    transactionService.getFinancialSummary = originalGetFinancialSummary;
  }
});

test("transaction controller validates pagination before querying", async () => {
  const originalSearch = transactionService.searchTransactions;
  let called = false;
  transactionService.searchTransactions = async () => {
    called = true;
    return { error: null, message: [] };
  };

  try {
    const invalidLimitResponse = createResponse();
    await searchTrasctions({
      user: { id: 7 },
      query: { limit: String(transactionService.MAX_TRANSACTION_PAGE_SIZE + 1) },
    }, invalidLimitResponse);
    assert.equal(invalidLimitResponse.statusCode, 400);

    const invalidCursorResponse = createResponse();
    await searchTrasctions({
      user: { id: 7 },
      query: { limit: "20", cursor: "invalid-cursor" },
    }, invalidCursorResponse);
    assert.equal(invalidCursorResponse.statusCode, 400);
    assert.equal(called, false);

    const invalidTypeResponse = createResponse();
    await searchTrasctions({
      user: { id: 7 },
      query: { limit: "20", typeId: "4" },
    }, invalidTypeResponse);
    assert.equal(invalidTypeResponse.statusCode, 400);

    const invalidStatusResponse = createResponse();
    await searchTrasctions({
      user: { id: 7 },
      query: { limit: "20", status: "archived" },
    }, invalidStatusResponse);
    assert.equal(invalidStatusResponse.statusCode, 400);

    const tooLongSearchResponse = createResponse();
    await searchTrasctions({
      user: { id: 7 },
      query: { limit: "20", search: "a".repeat(101) },
    }, tooLongSearchResponse);
    assert.equal(tooLongSearchResponse.statusCode, 400);
  } finally {
    transactionService.searchTransactions = originalSearch;
  }
});

test("transaction controller returns paginated results and preserves the legacy response shape", async () => {
  const originalSearch = transactionService.searchTransactions;
  const calls = [];
  transactionService.searchTransactions = async (...args) => {
    calls.push(args);
    return {
      error: null,
      message: [{ id: 1, toJSON: () => ({ id: 1, category: null }) }],
      ...(args[1] ? {
        pagination: { limit: 1, hasMore: false, nextCursor: null },
      } : {}),
    };
  };

  try {
    const paginatedResponse = createResponse();
    await searchTrasctions({
      user: { id: 7 },
      query: { limit: "1", typeId: "2", status: "pending", search: "conta" },
    }, paginatedResponse);
    assert.equal(paginatedResponse.statusCode, 200);
    assert.deepEqual(calls[0], [7, {
      limit: 1,
      cursor: null,
      filters: { typeId: 2, status: false, search: "conta" },
    }]);
    assert.deepEqual(paginatedResponse.body.data, [{ id: 1, category: null }]);
    assert.deepEqual(paginatedResponse.body.pagination, {
      limit: 1,
      hasMore: false,
      nextCursor: null,
    });

    const legacyResponse = createResponse();
    await searchTrasctions({ user: { id: 7 }, query: {} }, legacyResponse);
    assert.deepEqual(calls[1], [7, null]);
    assert.equal("pagination" in legacyResponse.body, false);
  } finally {
    transactionService.searchTransactions = originalSearch;
  }
});
