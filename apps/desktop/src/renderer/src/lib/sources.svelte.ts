/**
 * The source the operator is working on, shared by the SOURCES list and the boxes drawn over the
 * picture, so clicking in one place selects it in the other. Sources are tracked by name because
 * OBS hands out new scene-item ids whenever a scene is rebuilt.
 */
export const picked = $state<{ name: string | null }>({ name: null });

export const pick = (name: string | null): void => {
  picked.name = name;
};
