import { OrganizerModule as DbOrganizerModule, PlatformRole as DbPlatformRole } from '@prisma/client';
import { OrganizerModule, PlatformRole } from '@latike/types';

// The database enums and the shared enums the frontends use must list the
// same values, or the sidebar and the guards would disagree with the data.
describe('Prisma enums match @latike/types', () => {
  it('PlatformRole', () => {
    expect(Object.values(DbPlatformRole).sort()).toEqual(Object.values(PlatformRole).sort());
  });

  it('OrganizerModule', () => {
    expect(Object.values(DbOrganizerModule).sort()).toEqual(Object.values(OrganizerModule).sort());
  });
});
