"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { Op } = require("sequelize");
const { Debt, DebtInstallment, InvestmentMovement, Transaction } = require("../../models");
const transactionService = require("./Transaction.service");
const debtService = require("./Debt.service");

test("financial summary aggregates the authenticated user's ledger and signed investment movements", async () => {
  const originals = {
    sum: Transaction.sum,
    findInvestmentMovements: InvestmentMovement.findAll,
    settleDueInstallments: debtService.settleDueInstallments,
  };
  const sumCalls = [];
  Transaction.sum = async (field, options) => {
    sumCalls.push({ field, options });
    if (options.where.typeId === 1) return "1000.12";
    if (options.where.typeId === 2) return "250.10";
    return "600.00";
  };
  InvestmentMovement.findAll = async (options) => {
    assert.deepEqual(options.where, { user_id: 7 });
    assert.deepEqual(options.group, ["type"]);
    return [
      { type: "contribution", total: "350.00" },
      { type: "withdrawal", total: "75.00" },
    ];
  };
  debtService.settleDueInstallments = async (userId) => {
    assert.equal(userId, 7);
  };

  try {
    const result = await transactionService.getFinancialSummary(7);
    assert.equal(result.error, null);
    assert.deepEqual(result.data, {
      income: 1000.12,
      expense: 250.1,
      investment: 450,
      balance: 300.02,
    });
    assert.equal(sumCalls.length, 3);
    assert.deepEqual(sumCalls.map(({ options }) => options.where), [
      { user_id: 7, typeId: 1 },
      { user_id: 7, typeId: 2 },
      { user_id: 7, typeId: 3 },
    ]);
  } finally {
    Transaction.sum = originals.sum;
    InvestmentMovement.findAll = originals.findInvestmentMovements;
    debtService.settleDueInstallments = originals.settleDueInstallments;
  }
});

test("import links confirmed matching debt payments and skips already represented installments", async () => {
  const originals = {
    findDebts: Debt.findAll,
    updateInstallment: DebtInstallment.update,
    bulkCreate: Transaction.bulkCreate,
    databaseTransaction: Transaction.sequelize.transaction,
  };
  const installments = [
    {
      id: 21,
      installment_number: 1,
      amount: "439.79",
      due_date: "2026-11-07",
      status: "pending",
      transaction_id: null,
    },
    {
      id: 22,
      installment_number: 2,
      amount: "347.73",
      due_date: "2026-11-07",
      status: "paid",
      transaction_id: 501,
    },
  ];
  const debts = [
    {
      id: 9,
      name: "EMPRESTIMO 698312815",
      creditor: "BANCO",
      installment_count: 24,
      installments: [installments[0]],
    },
    {
      id: 10,
      name: "EMPRESTIMO 697035200",
      creditor: "BANCO",
      installment_count: 3,
      installments: [installments[1]],
    },
  ];
  const updated = [];
  let insertedRows = [];

  Debt.findAll = async () => debts;
  DebtInstallment.update = async (values, options) => {
    updated.push({ values, options });
    return [1];
  };
  Transaction.bulkCreate = async (rows) => {
    insertedRows = rows;
    return rows.map((row, index) => ({ id: 700 + index, ...row }));
  };
  Transaction.sequelize.transaction = async (callback) =>
    callback({ LOCK: { UPDATE: "UPDATE" } });

  try {
    const result = await transactionService.createTransactionsBatch(2, [
      {
        value: 439.79,
        typeId: 2,
        description: "Dívida: EMPRESTIMO 698312815 (1/24)",
        date: "2026-11-07",
        status: true,
        isSalary: false,
      },
      {
        value: 439.79,
        typeId: 2,
        description: "EMPRESTIMO 698312815 (1/24)",
        date: "2026-11-07",
        status: true,
        isSalary: false,
      },
      {
        value: 347.73,
        typeId: 2,
        description: "EMPRESTIMO 697035200 (2/3)",
        date: "2026-11-07",
        status: true,
        isSalary: false,
      },
      {
        value: 25,
        typeId: 2,
        description: "Compra no mercado",
        date: "2026-11-07",
        status: true,
        isSalary: false,
      },
    ]);

    assert.equal(result.error, null);
    assert.equal(result.count, 2);
    assert.equal(result.skippedDebtInstallments, 2);
    assert.equal(result.linkedDebtInstallments, 1);
    assert.equal(insertedRows.length, 2);
    assert.equal(updated.length, 1);
    assert.equal(updated[0].values.status, "paid");
    assert.equal(updated[0].values.transaction_id, 700);
    assert.ok(updated[0].values.paid_at instanceof Date);
    assert.equal(updated[0].values.auto_settle, true);
    assert.equal(updated[0].options.where.id, 21);
    assert.equal(updated[0].options.where.transaction_id, null);
  } finally {
    Debt.findAll = originals.findDebts;
    DebtInstallment.update = originals.updateInstallment;
    Transaction.bulkCreate = originals.bulkCreate;
    Transaction.sequelize.transaction = originals.databaseTransaction;
  }
});

test("import skips a pending debt installment instead of creating a second future expense", async () => {
  const originals = {
    findDebts: Debt.findAll,
    updateInstallment: DebtInstallment.update,
    bulkCreate: Transaction.bulkCreate,
    databaseTransaction: Transaction.sequelize.transaction,
  };
  Debt.findAll = async () => [{
    id: 9,
    name: "EMPRESTIMO 698312815",
    creditor: "BANCO",
    installment_count: 24,
    installments: [{
      id: 21,
      installment_number: 3,
      amount: "439.79",
      due_date: "2026-12-07",
      status: "pending",
      transaction_id: null,
    }],
  }];
  DebtInstallment.update = async () => {
    throw new Error("A parcela pendente não deve ser marcada como paga.");
  };
  Transaction.bulkCreate = async () => [];
  Transaction.sequelize.transaction = async (callback) =>
    callback({ LOCK: { UPDATE: "UPDATE" } });

  try {
    const result = await transactionService.createTransactionsBatch(2, [{
      value: 439.79,
      typeId: 2,
      description: "EMPRESTIMO 698312815",
      date: "2026-12-07",
      status: false,
      isSalary: false,
    }]);

    assert.equal(result.error, null);
    assert.equal(result.count, 0);
    assert.equal(result.skippedDebtInstallments, 1);
    assert.equal(result.linkedDebtInstallments, 0);
    assert.deepEqual(result, {
      error: null,
      count: 0,
      skippedDebtInstallments: 1,
      linkedDebtInstallments: 0,
    });
  } finally {
    Debt.findAll = originals.findDebts;
    DebtInstallment.update = originals.updateInstallment;
    Transaction.bulkCreate = originals.bulkCreate;
    Transaction.sequelize.transaction = originals.databaseTransaction;
  }
});

test("transaction updates use the authenticated owner and ignore client-supplied ownership fields", async () => {
  const originals = {
    findOne: Transaction.findOne,
    update: Transaction.update,
    findInstallment: DebtInstallment.findOne,
    findMovement: InvestmentMovement.findOne,
  };
  const queries = [];
  let update;

  Transaction.findOne = async (options) => {
    queries.push(options);
    return { id: 41 };
  };
  Transaction.update = async (values, options) => {
    update = { values, options };
    return [1];
  };
  DebtInstallment.findOne = async () => null;
  InvestmentMovement.findOne = async () => null;

  try {
    const result = await transactionService.updateTransaction(41, 7, {
      id: 99,
      userId: 2,
      user_id: 2,
      value: "25.00",
      categoryId: 4,
    });

    assert.equal(result.error, null);
    assert.deepEqual(queries.map(({ where }) => where), [
      { id: 41, user_id: 7 },
      { id: 41, user_id: 7 },
    ]);
    assert.deepEqual(update.values, { value: "25.00", category_id: 4 });
    assert.deepEqual(update.options.where, { id: 41, user_id: 7 });
  } finally {
    Transaction.findOne = originals.findOne;
    Transaction.update = originals.update;
    DebtInstallment.findOne = originals.findInstallment;
    InvestmentMovement.findOne = originals.findMovement;
  }
});

test("transaction search paginates by date and id and returns a stable next cursor", async () => {
  const originals = {
    findTransactions: Transaction.findAll,
    findInstallments: DebtInstallment.findAll,
    findMovements: InvestmentMovement.findAll,
    settleDueInstallments: debtService.settleDueInstallments,
  };
  let queryOptions;
  const rows = [
    { id: 10, date: "2026-12-04" },
    { id: 9, date: "2026-12-04" },
    { id: 8, date: "2026-12-03" },
  ].map((row) => ({ ...row, toJSON: () => ({ ...row }) }));

  Transaction.findAll = async (options) => {
    queryOptions = options;
    return rows;
  };
  DebtInstallment.findAll = async () => [];
  InvestmentMovement.findAll = async () => [];
  debtService.settleDueInstallments = async () => {};

  try {
    const result = await transactionService.searchTransactions(7, {
      limit: 2,
      cursor: { date: "2026-12-05", id: 12 },
    });

    assert.equal(result.error, null);
    assert.deepEqual(result.message.map(({ id }) => id), [10, 9]);
    assert.deepEqual(result.pagination, {
      limit: 2,
      hasMore: true,
      nextCursor: Buffer.from(JSON.stringify({ date: "2026-12-04", id: 9 })).toString("base64url"),
    });
    assert.equal(queryOptions.limit, 3);
    assert.deepEqual(queryOptions.order, [["date", "DESC"], ["id", "DESC"]]);
    assert.equal(queryOptions.where.user_id, 7);
    assert.equal(queryOptions.where[Op.and][0][Op.or][0].date[Op.lt], "2026-12-05");
    assert.equal(queryOptions.where[Op.and][0][Op.or][1][Op.and][1].id[Op.lt], 12);
  } finally {
    Transaction.findAll = originals.findTransactions;
    DebtInstallment.findAll = originals.findInstallments;
    InvestmentMovement.findAll = originals.findMovements;
    debtService.settleDueInstallments = originals.settleDueInstallments;
  }
});

test("transaction search applies server-side type, status, and escaped description filters", async () => {
  const originals = {
    findTransactions: Transaction.findAll,
    findInstallments: DebtInstallment.findAll,
    findMovements: InvestmentMovement.findAll,
    settleDueInstallments: debtService.settleDueInstallments,
  };
  let queryOptions;
  Transaction.findAll = async (options) => {
    queryOptions = options;
    return [];
  };
  DebtInstallment.findAll = async () => [];
  InvestmentMovement.findAll = async () => [];
  debtService.settleDueInstallments = async () => {};

  try {
    const result = await transactionService.searchTransactions(7, {
      limit: 16,
      cursor: null,
      filters: { typeId: 2, status: false, search: "mercado_50%" },
    });

    assert.equal(result.error, null);
    assert.equal(queryOptions.where.user_id, 7);
    assert.equal(queryOptions.where.typeId, 2);
    assert.equal(queryOptions.where.status, false);
    assert.equal(queryOptions.where.description[Op.like], "%mercado\\_50\\%%");
  } finally {
    Transaction.findAll = originals.findTransactions;
    DebtInstallment.findAll = originals.findInstallments;
    InvestmentMovement.findAll = originals.findMovements;
    debtService.settleDueInstallments = originals.settleDueInstallments;
  }
});

test("transaction cursor validation rejects malformed values", () => {
  assert.equal(transactionService.decodeTransactionCursor("invalid-cursor"), null);
  assert.equal(
    transactionService.decodeTransactionCursor(
      Buffer.from(JSON.stringify({ date: "2026-12-03", id: -1 })).toString("base64url"),
    ),
    null,
  );
});
