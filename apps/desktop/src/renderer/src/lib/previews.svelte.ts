/** Latest preview image per scene (pushed by the core only for the scenes we watch). */
export const previews: Record<string, string> = $state({});

window.api.onScenePreview(({ scene, image }) => {
  previews[scene] = image;
});
