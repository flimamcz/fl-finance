// src/app/controllers/Transaction.controller.js - VERSÃO COM CATEGORIAS
const transactionService = require("../services/Transaction.service");
const backupImportService = require("../services/BackupImport.service");

const searchTrasctions = async (req, res) => {
  try {
    
    // Verificar se o usuário está autenticado
    if (!req.user || !req.user.id) {
      return res.status(401).json({ 
        error: true, 
        message: "Usuário não autenticado" 
      });
    }
    
    const userId = req.user.id;
    const paginationRequested = req.query.limit !== undefined || req.query.cursor !== undefined;
    let pagination = null;

    if (paginationRequested) {
      const limit = req.query.limit === undefined ? 100 : Number(req.query.limit);
      if (
        !Number.isInteger(limit)
        || limit < 1
        || limit > transactionService.MAX_TRANSACTION_PAGE_SIZE
      ) {
        return res.status(400).json({
          error: true,
          message: `O limite deve ser um número entre 1 e ${transactionService.MAX_TRANSACTION_PAGE_SIZE}.`,
        });
      }

      let cursor = null;
      if (req.query.cursor !== undefined) {
        cursor = transactionService.decodeTransactionCursor(req.query.cursor);
        if (!cursor) {
          return res.status(400).json({ error: true, message: "Cursor de transações inválido." });
        }
      }

      let typeId = null;
      if (req.query.typeId !== undefined && req.query.typeId !== "all") {
        typeId = Number(req.query.typeId);
        if (!Number.isInteger(typeId) || typeId < 1 || typeId > 3) {
          return res.status(400).json({ error: true, message: "Tipo de transação inválido." });
        }
      }

      let status;
      if (req.query.status !== undefined && req.query.status !== "all") {
        if (!["confirmed", "pending"].includes(req.query.status)) {
          return res.status(400).json({ error: true, message: "Status de transação inválido." });
        }
        status = req.query.status === "confirmed";
      }

      const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
      if (search.length > 100) {
        return res.status(400).json({ error: true, message: "A busca deve ter até 100 caracteres." });
      }

      const filters = {
        ...(typeId ? { typeId } : {}),
        ...(status !== undefined ? { status } : {}),
        ...(search ? { search } : {}),
      };
      pagination = {
        limit,
        cursor,
        ...(Object.keys(filters).length > 0 ? { filters } : {}),
      };
    }

    const { error, message, pagination: pageInfo } =
      await transactionService.searchTransactions(userId, pagination);
    
    if (error) {
      return res.status(404).json({ 
        error: true, 
        message 
      });
    }

    
    // ✅ MELHORIA: Formata resposta para incluir categoria de forma amigável
    const formattedData = message.map(transaction => {
      const trans = transaction.toJSON ? transaction.toJSON() : transaction;
      return {
        ...trans,
        category: trans.category || null
      };
    });

    return res.status(200).json({
      error: false,
      data: formattedData,
      count: formattedData.length,
      ...(pageInfo ? { pagination: pageInfo } : {}),
    });
    
  } catch (error) {
    console.error("Transaction lookup failed:", error.name);
    return res.status(500).json({ 
      error: true, 
      message: "Erro interno no servidor" 
    });
  }
};

const getFinancialSummary = async (req, res) => {
  try {
    if (!req.user || !req.user.id) {
      return res.status(401).json({
        error: true,
        message: "Usuário não autenticado",
      });
    }

    const result = await transactionService.getFinancialSummary(req.user.id);
    if (result.error) {
      return res.status(500).json({
        error: true,
        message: result.message,
      });
    }

    return res.status(200).json({ error: false, data: result.data });
  } catch (error) {
    console.error("Financial summary lookup failed:", error.name);
    return res.status(500).json({
      error: true,
      message: "Erro interno no servidor",
    });
  }
};

const createTrasaction = async (req, res) => {
  try {
    
    // Verificar autenticação
    if (!req.user || !req.user.id) {
      return res.status(401).json({ 
        error: true, 
        message: "Usuário não autenticado" 
      });
    }
    
    const { value, typeId, categoryId, description, date, status, isSalary } = req.body;
    
    // Validar campos obrigatórios
    if (!value || !description || !date) {
      return res.status(400).json({ 
        error: true, 
        message: "Campos obrigatórios: value, description, date" 
      });
    }
    
    // ✅ NOVO: Valida categoryId se fornecido
    if (categoryId && typeof categoryId !== 'number') {
      return res.status(400).json({ 
        error: true, 
        message: "categoryId deve ser um número" 
      });
    }

    if (isSalary !== undefined && typeof isSalary !== "boolean") {
      return res.status(400).json({
        error: true,
        message: "isSalary deve ser verdadeiro ou falso"
      });
    }

    if (isSalary === true && Number(typeId) !== 1) {
      return res.status(400).json({
        error: true,
        message: "Somente uma receita pode ser marcada como salário"
      });
    }
    
    const transactionData = { 
      value, 
      typeId, 
      description, 
      date, 
      status: status !== undefined ? status : true,
      isSalary: Number(typeId) === 1 && isSalary === true,
      user_id: req.user.id
    };
    
    // ✅ NOVO: Adiciona categoryId se fornecido
    if (categoryId) {
      transactionData.categoryId = categoryId;
    }
    
    
    const { error, message } = await transactionService.createTransaction(transactionData);

    if (error) {
      return res.status(400).json({ 
        error: true, 
        message 
      });
    }

    const returnMessage = {
      error: false,
      message: "Transação criada com sucesso!",
      data: message
    };

    return res.status(201).json(returnMessage);
    
  } catch (error) {
    console.error("Transaction creation failed:", error.name);
    return res.status(500).json({ 
      error: true, 
      message: "Erro interno no servidor" 
    });
  }
};

const importTransactions = async (req, res) => {
  try {
    if (!req.user || !req.user.id) {
      return res.status(401).json({ error: true, message: "Usuário não autenticado" });
    }

    const { transactions } = req.body || {};
    if (!Array.isArray(transactions) || transactions.length === 0) {
      return res.status(400).json({ error: true, message: "Envie ao menos uma transação para importar." });
    }
    if (transactions.length > 500) {
      return res.status(413).json({ error: true, message: "Importe no máximo 500 transações por vez." });
    }

    const normalizedTransactions = [];
    for (const [index, transaction] of transactions.entries()) {
      const rowNumber = index + 1;
      const value = Number(transaction?.value);
      const typeId = Number(transaction?.typeId);
      const description = typeof transaction?.description === "string"
        ? transaction.description.trim()
        : "";
      const date = String(transaction?.date || "");
      const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date)
        ? new Date(`${date}T00:00:00.000Z`)
        : null;

      if (!Number.isFinite(value) || value <= 0) {
        return res.status(400).json({ error: true, message: `Linha ${rowNumber}: o valor precisa ser maior que zero.` });
      }
      if (![1, 2, 3].includes(typeId)) {
        return res.status(400).json({ error: true, message: `Linha ${rowNumber}: selecione receita, despesa ou investimento.` });
      }
      if (!description || description.length > 255) {
        return res.status(400).json({ error: true, message: `Linha ${rowNumber}: descrição obrigatória com até 255 caracteres.` });
      }
      if (!parsedDate || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) {
        return res.status(400).json({ error: true, message: `Linha ${rowNumber}: data inválida.` });
      }
      if (typeof transaction.status !== "boolean" || typeof transaction.isSalary !== "boolean") {
        return res.status(400).json({ error: true, message: `Linha ${rowNumber}: status ou identificação de salário inválidos.` });
      }
      if (typeId !== 1 && transaction.isSalary) {
        return res.status(400).json({ error: true, message: `Linha ${rowNumber}: somente receitas podem ser marcadas como salário.` });
      }

      normalizedTransactions.push({
        value,
        typeId,
        description,
        date,
        status: transaction.status,
        isSalary: transaction.isSalary,
      });
    }

    const result = await transactionService.createTransactionsBatch(req.user.id, normalizedTransactions);
    if (result.error) {
      return res.status(500).json({ error: true, message: result.message });
    }

    return res.status(201).json({
      error: false,
      count: result.count,
      skippedDebtInstallments: result.skippedDebtInstallments,
      linkedDebtInstallments: result.linkedDebtInstallments,
    });
  } catch (error) {
    console.error("Transaction import failed:", error.name);
    return res.status(500).json({ error: true, message: "Erro interno ao importar transações." });
  }
};

const importBackup = async (req, res) => {
  try {
    if (!req.user || !req.user.id) {
      return res.status(401).json({ error: true, message: "Usuário não autenticado." });
    }

    const result = await backupImportService.importBackup(req.user.id, req.body?.backup);
    return res.status(201).json({ error: false, ...result });
  } catch (error) {
    if (error.name === "BackupValidationError") {
      return res.status(400).json({ error: true, message: error.message });
    }
    console.error("Backup restore failed:", error.name);
    return res.status(500).json({ error: true, message: "Erro interno ao restaurar o backup. Nenhum dado foi gravado." });
  }
};

const updateTransaction = async (req, res) => {
  try {
    
    // Verificar autenticação
    if (!req.user || !req.user.id) {
      return res.status(401).json({ 
        error: true, 
        message: "Usuário não autenticado" 
      });
    }
    
    if (!req.body.id) {
      return res.status(400).json({ 
        error: true, 
        message: "ID da transação é obrigatório" 
      });
    }
    
    const editableFields = ["value", "typeId", "description", "date", "status", "isSalary", "categoryId"];
    const updateData = Object.fromEntries(
      editableFields
        .filter((field) => Object.prototype.hasOwnProperty.call(req.body, field))
        .map((field) => [field, req.body[field]])
    );

    if (updateData.isSalary !== undefined && typeof updateData.isSalary !== "boolean") {
      return res.status(400).json({
        error: true,
        message: "isSalary deve ser verdadeiro ou falso"
      });
    }

    if (updateData.isSalary === true && Number(updateData.typeId) !== 1) {
      return res.status(400).json({
        error: true,
        message: "Somente uma receita pode ser marcada como salário"
      });
    }
    if (updateData.typeId !== undefined && Number(updateData.typeId) !== 1 && updateData.isSalary === undefined) {
      updateData.isSalary = false;
    }
    
    // ✅ NOVO: Valida categoryId se fornecido
    if (updateData.categoryId && typeof updateData.categoryId !== 'number') {
      return res.status(400).json({ 
        error: true, 
        message: "categoryId deve ser um número" 
      });
    }
    
    
    const { error, message } = await transactionService.updateTransaction(
      req.body.id,
      req.user.id,
      updateData
    );
    
    if (error) {
      return res.status(400).json({ 
        error: true, 
        message 
      });
    }

    return res.status(200).json({ 
      error: false,
      message: typeof message === 'string' ? message : "Transação atualizada com sucesso!",
      data: typeof message === 'object' ? message : undefined
    });
    
  } catch (error) {
    console.error("Transaction update failed:", error.name);
    return res.status(500).json({ 
      error: true, 
      message: "Erro interno no servidor" 
    });
  }
};

const deleteTransaction = async (req, res) => {
  try {
    
    // Verificar autenticação
    if (!req.user || !req.user.id) {
      return res.status(401).json({ 
        error: true, 
        message: "Usuário não autenticado" 
      });
    }
    
    const transactionId = req.params.id;
    const userId = req.user.id;
    
    if (!transactionId) {
      return res.status(400).json({ 
        error: true, 
        message: "ID da transação é obrigatório" 
      });
    }
    
    
    const { error, message } = await transactionService.deleteTransaction(transactionId, userId);

    if (error) {
      return res.status(400).json({ 
        error: true, 
        message 
      });
    }

    return res.status(200).json({ 
      error: false,
      message 
    });
    
  } catch (error) {
    console.error("Transaction deletion failed:", error.name);
    return res.status(500).json({ 
      error: true, 
      message: "Erro interno no servidor" 
    });
  }
};

// ✅ NOVO CONTROLLER: Buscar categorias por tipo
const getCategoriesByType = async (req, res) => {
  try {
    
    const { typeId } = req.params;
    
    if (!typeId) {
      return res.status(400).json({ 
        error: true, 
        message: "typeId é obrigatório" 
      });
    }
    
    const typeIdNumber = parseInt(typeId, 10);
    
    if (isNaN(typeIdNumber) || typeIdNumber < 1 || typeIdNumber > 3) {
      return res.status(400).json({ 
        error: true, 
        message: "typeId deve ser 1 (Receita), 2 (Despesa) ou 3 (Investimento)" 
      });
    }
    
    const { error, message } = await transactionService.getCategoriesByType(typeIdNumber);
    
    if (error) {
      return res.status(404).json({ 
        error: true, 
        message 
      });
    }

    
    return res.status(200).json({
      error: false,
      data: message,
      count: message.length,
      typeId: typeIdNumber
    });
    
  } catch (error) {
    console.error("Category lookup failed:", error.name);
    return res.status(500).json({ 
      error: true, 
      message: "Erro interno no servidor" 
    });
  }
};

// ✅ NOVO CONTROLLER: Buscar todas as categorias
const getAllCategories = async (req, res) => {
  try {
    
    const { error, message, grouped } = await transactionService.getAllCategories();
    
    if (error) {
      return res.status(404).json({ 
        error: true, 
        message 
      });
    }

    
    return res.status(200).json({
      error: false,
      data: message,
      grouped: grouped || {},
      count: message.length
    });
    
  } catch (error) {
    console.error("Category listing failed:", error.name);
    return res.status(500).json({ 
      error: true, 
      message: "Erro interno no servidor" 
    });
  }
};

// ✅ NOVO CONTROLLER: Validar categoria (opcional)
const validateCategory = async (req, res) => {
  try {
    
    const { categoryId, typeId } = req.body;
    
    if (!categoryId || !typeId) {
      return res.status(400).json({ 
        error: true, 
        message: "categoryId e typeId são obrigatórios" 
      });
    }
    
    // Busca categorias do tipo especificado
    const { error, message } = await transactionService.getCategoriesByType(typeId);
    
    if (error) {
      return res.status(404).json({ 
        error: true, 
        message 
      });
    }
    
    // Verifica se a categoria existe e pertence ao tipo correto
    const categoryExists = message.some(cat => cat.id === categoryId);
    
    if (!categoryExists) {
      return res.status(400).json({ 
        error: true, 
        message: "Categoria não encontrada ou não pertence ao tipo especificado" 
      });
    }
    
    return res.status(200).json({
      error: false,
      message: "Categoria válida",
      valid: true
    });
    
  } catch (error) {
    console.error("Category validation failed:", error.name);
    return res.status(500).json({ 
      error: true, 
      message: "Erro interno no servidor" 
    });
  }
};

module.exports = {
  searchTrasctions,
  getFinancialSummary,
  createTrasaction,
  importTransactions,
  importBackup,
  deleteTransaction,
  updateTransaction,
  getCategoriesByType,    // ✅ NOVO
  getAllCategories,       // ✅ NOVO
  validateCategory        // ✅ NOVO (opcional)
};