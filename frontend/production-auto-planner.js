(function (root) {
  const dayMs = 86_400_000;
  const dateAt = time => new Date(time).toISOString().slice(0, 10);
  const dayNumber = date => Date.parse(`${date}T00:00:00Z`);
  const quantityAt = (rate, minutes) => Math.floor(rate * minutes / 60 + 1e-7);
  const orderKey = job => JSON.stringify([job.purchaseOrderId, job.stage]);
  const equipmentKey = (process, machine) => JSON.stringify([process, machine]);

  function schedule({ startDate, orders, fixedDays, machines, dayType, extraHolidays = [] }) {
    const start = dayNumber(startDate);
    const last = Math.min(start + 731 * dayMs, Math.max(start + 30 * dayMs,
      ...orders.map(order => order.dueDate ? dayNumber(order.dueDate) + 30 * dayMs : start)));
    const days = [];
    for (let time = start; time <= last; time += dayMs) {
      const date = dateAt(time);
      const type = dayType(date, extraHolidays);
      if (!type) break;
      days.push({ date, type, saturday: type === "weekend" && new Date(time).getUTCDay() === 6 });
    }

    function allocate({ saturday = false, weekdayHours = 8 } = {}) {
      const elapsedWorkdays = new Map();
      let workingDays = 0;
      for (const day of days) {
        const open = day.type === "weekday" || (saturday && day.saturday);
        elapsedWorkdays.set(day.date, {before:workingDays, through:workingDays + Number(open)});
        workingDays += Number(open);
      }
      const reservations = new Map();
      for (const day of days) {
        for (const job of fixedDays.get(day.date) || []) {
          if (!job.machine || !job.quantity) continue;
          const key = orderKey(job);
          const entries = reservations.get(key) || [];
          entries.push({date:day.date, quantity:job.quantity});
          reservations.set(key, entries);
        }
      }
      const work = orders.map(order => ({
        ...order,
        stages: order.stages.map(stage => {
          let uncovered = stage.quantity;
          const booked = new Map();
          for (const entry of reservations.get(orderKey({purchaseOrderId:order.id, stage:stage.stage})) || []) {
            const quantity = Math.min(uncovered, entry.quantity);
            uncovered -= quantity;
            booked.set(entry.date, (booked.get(entry.date) || 0) + quantity);
          }
          return { ...stage, remaining:stage.quantity, uncovered, booked };
        }),
        completedOn: "",
        dailyShortfall: 0,
        lateQuantity: 0
      }));
      const assignments = [];
      for (const day of days) {
        const minutes = day.type === "weekday" ? weekdayHours * 60 : day.saturday && saturday ? 480 : 0;
        const fixed = fixedDays.get(day.date) || [];
        const used = new Map();
        const fixedKeys = new Set();
        for (const job of fixed) {
          if (job.otherFactory) continue;
          const key = equipmentKey(job.process, job.machine);
          if (job.machine) used.set(key, (used.get(key) || 0) + job.minutes);
          const stageKey = orderKey(job);
          fixedKeys.add(stageKey);
        }

        const pending = [];
        for (const order of work) {
          if (order.completedOn) continue;
          const stage = order.stages.find(item => item.remaining > 0);
          if (!stage) continue;
          for (const item of order.stages) item.remaining = Math.max(0, item.remaining - (item.booked.get(day.date) || 0));
          if (!order.stages.some(item => item.remaining > 0)) order.completedOn = day.date;
          if (!stage.remaining || !stage.uncovered || fixedKeys.has(orderKey({purchaseOrderId:order.id,stage:stage.stage}))) continue;
          if (!minutes || (day.type !== "weekday" && (!order.dueDate || day.date > order.dueDate))) continue;
          const remainingDays = !order.dueDate ? Infinity : order.dueDate < day.date ? 0
            : (elapsedWorkdays.get(order.dueDate)?.through ?? workingDays) - elapsedWorkdays.get(day.date).before;
          const workDays = order.stages.reduce((sum, item) => sum + (item.remaining ? Math.ceil(item.remaining / (item.rate * 8)) : 0), 0);
          pending.push({ order, stage, slack: remainingDays - workDays });
        }
        pending.sort((a,b) => Number(Boolean(b.order.dailyMinimum)) - Number(Boolean(a.order.dailyMinimum))
          || a.slack - b.slack || (a.order.dueDate || "9999").localeCompare(b.order.dueDate || "9999")
          || a.order.id.localeCompare(b.order.id));
        const deliveredToday = new Map();
        for (const {order, stage} of pending) {
          const eligibleMinutes = (order.dueDate && day.date <= order.dueDate) || order.dailyMinimum ? minutes : Math.min(480, minutes);
          const equipment = machines[stage.process] || [];
          const required = Math.ceil(stage.uncovered / stage.rate * 60 - 1e-7);
          const candidates = equipment.map(machine => ({
            machine,
            key: equipmentKey(stage.process, machine)
          })).map(item => ({...item, available:Math.max(0, eligibleMinutes - (used.get(item.key) || 0))})).sort((a,b) => {
            const aFits = a.available >= required, bFits = b.available >= required;
            return Number(bFits) - Number(aFits)
              || (aFits && bFits ? a.available - b.available : b.available - a.available)
              || Number(b.machine === stage.preferredMachine) - Number(a.machine === stage.preferredMachine);
          });
          const machine = candidates[0];
          if (!machine) continue;
          const taken = used.get(machine.key) || 0;
          const available = eligibleMinutes - taken;
          const maximum = quantityAt(stage.rate, available);
          if (maximum <= 0) continue;
          const quantity = Math.min(stage.uncovered, maximum);
          const workMinutes = Math.min(available, Math.ceil(quantity / stage.rate * 60 - 1e-7));
          used.set(machine.key, taken + workMinutes);
          const remainingBefore = stage.remaining;
          stage.remaining -= quantity;
          stage.uncovered -= quantity;
          assignments.push({ date: day.date, orderId: order.id, stage: stage.stage, process: stage.process,
            machine: machine.machine, stageLabel:stage.label, quantity, minutes: workMinutes, remainingBefore });
          if (stage === order.stages.at(-1)) deliveredToday.set(order.id, quantity);
          if (!order.stages.some(item => item.remaining > 0)) order.completedOn = day.date;
        }

        for (const order of work) {
          const final = order.stages.at(-1);
          if (day.date === order.dueDate && !order.completedOn) order.lateQuantity = Math.max(0, ...order.stages.map(stage => stage.remaining));
          if (day.type === "weekday" && order.dailyMinimum && (!order.completedOn || order.completedOn === day.date)) {
            const made = (deliveredToday.get(order.id) || 0) + (final.booked.get(day.date) || 0);
            order.dailyShortfall += Math.max(0, Math.min(order.dailyMinimum, final.remaining + made) - made);
          }
        }
        if (work.every(order => order.completedOn)) break;
      }
      for (const order of work) {
        order.remaining = Math.max(0, ...order.stages.map(stage => stage.remaining));
        if (order.dueDate && order.dueDate < startDate) order.lateQuantity = Math.max(...order.stages.map(stage => stage.quantity));
        if (order.dueDate && order.dueDate > (days.at(-1)?.date || "") && !order.completedOn) order.lateQuantity = order.remaining;
      }
      return { assignments, orders: work, lastDate: days.at(-1)?.date || "" };
    }

    const score = result => [
      result.orders.filter(order => order.lateQuantity > 0 || order.remaining > 0 || order.dailyShortfall > 0).length,
      result.orders.reduce((total, order) => total + order.lateQuantity + order.remaining + order.dailyShortfall, 0)
    ];
    let best = allocate();
    for (const profile of [{saturday:true}, {saturday:true,weekdayHours:9}, {saturday:true,weekdayHours:10}]) {
      const previous = score(best);
      if (!previous.some(Boolean)) break;
      const candidate = allocate(profile);
      const next = score(candidate);
      if (next[0] < previous[0] || (next[0] === previous[0] && next[1] < previous[1])) best = candidate;
    }
    return best;
  }

  root.SeungjinProductionAutoPlanner = { schedule };
})(globalThis);
