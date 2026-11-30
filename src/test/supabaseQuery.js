// Construtor de consultas falsas do supabase-js para testes de telas.
// Cada chamada a from(table) devolve uma consulta encadeável que registra
// a operação, o payload e os filtros; ao ser aguardada (ou em single /
// maybeSingle) chama `resolve(call)` para obter `{ data, error }`.

/**
 * @typedef {{
 *   table: string,
 *   op: 'select' | 'insert' | 'update' | 'delete',
 *   payload: any,
 *   columns: string | undefined,
 *   filters: Array<[string, string, any]>,
 *   single: boolean,
 * }} FakeCall
 */

/**
 * @param {(call: FakeCall) => { data?: any, error?: any }} resolve
 */
export function createFakeSupabase(resolve) {
  /** @type {FakeCall[]} */
  const calls = [];

  function from(table) {
    /** @type {FakeCall} */
    const call = { table, op: 'select', payload: undefined, columns: undefined, filters: [], single: false };
    let recorded = false;
    const run = () => {
      if (!recorded) { calls.push(call); recorded = true; }
      return Promise.resolve(resolve(call) ?? { data: null, error: null });
    };
    const query = {
      select(columns) {
        if (call.op === 'select') call.columns = columns;
        return query;
      },
      insert(payload) { call.op = 'insert'; call.payload = payload; return query; },
      update(payload) { call.op = 'update'; call.payload = payload; return query; },
      delete() { call.op = 'delete'; return query; },
      eq(col, val) { call.filters.push(['eq', col, val]); return query; },
      in(col, val) { call.filters.push(['in', col, val]); return query; },
      is(col, val) { call.filters.push(['is', col, val]); return query; },
      like(col, val) { call.filters.push(['like', col, val]); return query; },
      not(col, op, val) { call.filters.push([`not.${op}`, col, val]); return query; },
      order() { return query; },
      limit() { return query; },
      single() { call.single = true; return run(); },
      maybeSingle() { call.single = true; return run(); },
      then(onFulfilled, onRejected) { return run().then(onFulfilled, onRejected); },
    };
    return query;
  }

  return { from, calls };
}

/** Valor do filtro `eq` de uma chamada registrada. */
export function eqValue(call, col) {
  return call.filters.find(([op, c]) => op === 'eq' && c === col)?.[2];
}
