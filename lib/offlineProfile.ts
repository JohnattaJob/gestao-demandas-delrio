export function offlineProfileArgs(name: string, areas: string[], active: boolean) {
  const trimmed = name.trim();
  if (trimmed.length < 2 || trimmed.length > 100 || /[<>\u0000-\u001f]/.test(trimmed))
    throw new Error("Confira o nome completo.");
  if (!areas.length || areas.some(id => !id) || new Set(areas).size !== areas.length)
    throw new Error("Selecione pelo menos uma área válida.");
  return { p_name: trimmed, p_areas: areas, p_active: active };
}
