export type Identity = { actorId: string; tenantId?: string };

export interface IdentityProvider { authenticate(credential: string): Promise<Identity | null>; }

export class StaticIdentityProvider implements IdentityProvider {
  constructor(private readonly identities: ReadonlyMap<string, Identity>) {}
  async authenticate(credential: string): Promise<Identity | null> { return this.identities.get(credential) ?? null; }
}
