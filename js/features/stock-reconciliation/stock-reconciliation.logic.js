export function buildStockAllocations(rows, root) {
  return rows.map((row) => {
    const container = root.querySelector(`[data-allocation-container="${row.sourceIndex}"]`);
    const allocations = [...container.querySelectorAll('.stock-allocation')].map((element) => {
      const destination = element.querySelector('.allocation-destination').value;
      const quantity = Number(element.querySelector('.allocation-quantity').value);
      if (destination === 'new') return { createNew: true, quantity, mrp: element.querySelector('.allocation-mrp').value, batchCode: element.querySelector('.allocation-batch').value };
      return { variantId: destination, quantity };
    });
    return { sourceIndex: row.sourceIndex, allocations };
  });
}

export function validateAllocationInputs(rows, root) {
  const errors = [];
  for (const row of rows) {
    const container = root.querySelector(`[data-allocation-container="${row.sourceIndex}"]`);
    const allocations = [...container.querySelectorAll('.stock-allocation')];
    const total = allocations.reduce((sum, element) => sum + Number(element.querySelector('.allocation-quantity').value || 0), 0);
    if (!row.productId) errors.push(`${row.productName}: product could not be matched.`);
    else if (total !== row.quantity) errors.push(`${row.productName}: allocated ${total} of ${row.quantity} units.`);
    else if (allocations.some((element) => !element.querySelector('.allocation-destination').value || Number(element.querySelector('.allocation-quantity').value) <= 0)) errors.push(`${row.productName}: complete every allocation.`);
  }
  return errors;
}
