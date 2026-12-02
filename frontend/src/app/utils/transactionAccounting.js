export const getTransactionTypeId = (transaction) =>
  transaction?.investmentMovement ? 3 : Number(transaction?.typeId);

export const getInvestmentAmount = (transaction) => {
  const amount = Number.parseFloat(transaction?.value) || 0;
  return transaction?.investmentMovement?.type === "withdrawal" ? -amount : amount;
};

export const getTransactionBalanceImpact = (transaction) => {
  const amount = Number.parseFloat(transaction?.value) || 0;
  const typeId = getTransactionTypeId(transaction);

  if (typeId === 1) return amount;
  if (typeId === 2) return -amount;
  if (typeId === 3) {
    return transaction?.investmentMovement?.type === "withdrawal" ? amount : -amount;
  }
  return 0;
};
