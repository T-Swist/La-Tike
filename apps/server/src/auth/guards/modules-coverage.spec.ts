import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Reflector } from '@nestjs/core';
import { PlatformRole } from '@latike/types';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { classify } from './modules.guard';

// Fails CI when a handler that admits organizer staff has neither @Modules
// nor @BaseAccess. The ModulesGuard would refuse staff there at runtime
// (fail closed); this catches the omission before anyone hits it.

const PATH_METADATA = 'path';
const SRC = join(__dirname, '..', '..');
const reflector = new Reflector();

function controllerFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return controllerFiles(path);
    return entry.name.endsWith('.controller.ts') ? [path] : [];
  });
}

interface Handler {
  id: string;
  staff: boolean;
  classified: boolean;
}

function handlers(): Handler[] {
  return controllerFiles(SRC).flatMap((file) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const exported = Object.values(require(file) as Record<string, unknown>);
    return exported
      .filter(
        (value): value is { name: string; prototype: Record<string, unknown> } =>
          typeof value === 'function',
      )
      .filter((cls) => Reflect.getMetadata(PATH_METADATA, cls) !== undefined)
      .flatMap((cls) =>
        Object.getOwnPropertyNames(cls.prototype)
          .filter((name) => name !== 'constructor')
          .map((name) => ({ name, fn: cls.prototype[name] }))
          .filter(
            ({ fn }) =>
              typeof fn === 'function' && Reflect.getMetadata(PATH_METADATA, fn) !== undefined,
          )
          .map(({ name, fn }) => {
            const roles: PlatformRole[] | undefined =
              Reflect.getMetadata(ROLES_KEY, fn as object) ?? Reflect.getMetadata(ROLES_KEY, cls);
            return {
              id: `${cls.name}.${name}`,
              staff: !!roles?.includes(PlatformRole.ORGANIZER_STAFF),
              classified: classify(reflector, [fn as object, cls]) !== 'unclassified',
            };
          }),
      );
  });
}

describe('organizer staff handler coverage', () => {
  const all = handlers();

  it('finds the controllers (guards against the walk silently matching nothing)', () => {
    expect(all.map((h) => h.id)).toContain('AuthController.login');
  });

  it('classifies every handler that admits ORGANIZER_STAFF', () => {
    expect(all.filter((h) => h.staff && !h.classified).map((h) => h.id)).toEqual([]);
  });
});
