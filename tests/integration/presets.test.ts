import { beforeEach, describe, expect, it } from 'vitest';
import { createTestContext, type TestContext } from '../helpers/context.js';

let ctx: TestContext;
beforeEach(async () => {
  ctx = await createTestContext();
});

describe('battle presets', () => {
  it('saves current settings, applies them back and deletes the preset', async () => {
    const s = ctx.services.settings;
    await s.update({ prizeEnabled: true, prizeBase: 300, paidVotesEnabled: true }, null);
    const big = await s.savePreset('  Батл   300⭐ ', null);
    expect(big.name).toBe('Батл 300⭐');

    await s.update({ prizeBase: 150, paidVotesEnabled: false }, null);
    await s.savePreset('Батл 150⭐', null);
    expect((await s.listPresets()).map((p) => p.name).sort()).toEqual(['Батл 150⭐', 'Батл 300⭐']);

    await s.applyPreset(big.id, null);
    const applied = await s.get();
    expect(applied.prizeBase).toBe(300);
    expect(applied.paidVotesEnabled).toBe(true);

    // Saving under the same name overwrites instead of duplicating.
    await s.savePreset('Батл 300⭐', null);
    expect(await ctx.prisma.battlePreset.count()).toBe(2);

    expect(await s.deletePreset(big.id, null)).toBe(true);
    expect(await s.getPreset(big.id)).toBeNull();
    expect(await s.applyPreset(big.id, null)).toBeNull();
  });

  it('rejects empty names', async () => {
    await expect(ctx.services.settings.savePreset('   ', null)).rejects.toThrow(RangeError);
  });
});
