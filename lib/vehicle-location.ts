function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function formatVehicleAddress(response: unknown): string | undefined {
  if (!isRecord(response) || !Array.isArray(response.addressComponents)) return undefined;
  const components = response.addressComponents.filter(isRecord);

  const findComponent = (desiredTypes: string[]): string | undefined => {
    const component = components.find(
      (item) =>
        typeof item.longName === 'string' &&
        Array.isArray(item.types) &&
        item.types.some(
          (type) => typeof type === 'string' && desiredTypes.includes(type),
        ),
    );
    return typeof component?.longName === 'string' ? component.longName : undefined;
  };

  const streetName = findComponent(['route', 'street', 'road']);
  const streetNumber = findComponent(['street_number']);
  const city = findComponent(['postal_town', 'locality', 'administrative_area_level_2']);
  const streetAddress = [streetName, streetNumber].filter(Boolean).join(' ');
  const address = [streetAddress, city].filter(Boolean).join(', ');
  return address || undefined;
}
