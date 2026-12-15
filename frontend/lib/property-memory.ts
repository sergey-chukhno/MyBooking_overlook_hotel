let inMemoryActivePropertyId: string | null = null;

export function getActivePropertyId(): string | null {
  return inMemoryActivePropertyId;
}

export function setActivePropertyId(propertyPublicId: string | null): void {
  inMemoryActivePropertyId = propertyPublicId;
}
