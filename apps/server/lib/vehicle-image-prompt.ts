export const vehicleImagePrompt = `
Create a clean, consistent Uber-style vehicle listing image from the supplied source vehicle details.

Render only the vehicle itself. Preserve the vehicle's real make/model body shape, proportions, colour, trim details, lights, grille, wheels, mirrors, windows, and distinctive design features as accurately as possible.

The final image must match the polished EVOX / rideshare vehicle preview style: a studio-quality automotive catalogue render on a pure white background, with soft panel gloss reflections, clean lighting, crisp edges, natural window tint, realistic tyres, subtle ground contact shadow, and no visible environment.

The vehicle must be shown at a consistent 45-degree front three-quarter angle from straight-on, facing toward the viewer (front of the vehicle pointed to the right-side of the image), similar to the vehicle images used in Uber/rideshare apps to show riders what car is arriving. Use a slightly elevated eye-level perspective, not a dramatic low-angle or wide-angle shot.

Remove and ignore all background elements from the source image, including roads, buildings, people, other cars, signs, trees, reflections of scenery, number plates if unclear, dealership graphics, watermarks, text, logos unrelated to the vehicle manufacturer, borders, and shadows from the original scene. Do not copy the original background.

The output should look like a professionally photographed or rendered stock vehicle image: clean, centred, isolated, consistent scale, with the full car visible and not cropped. Use realistic proportions, no stylisation, no cartoon effect, no cinematic scene, no artificial decorations, and no added accessories.

Composition requirements:
- White or transparent-looking studio background, but rendered as pure white.
- Vehicle centred horizontally.
- Full vehicle visible, including all wheels and bumpers.
- Front three-quarter view at approximately 45 degrees.
- Front of the car facing slightly toward the left unless the source image clearly supports the opposite orientation.
- Soft, realistic shadow directly beneath the vehicle.
- High-resolution, sharp, commercial catalogue quality.
- Consistent lighting across all generated vehicle images.

Do not invent a different vehicle. Do not change the car into another model. Do not add people, luggage, roads, city backgrounds, signage, UI overlays, or text.

Match the visual treatment, scale, lighting, camera angle, white background, and shadow style of the reference Uber/EVOX-style vehicle images. The result should appear as one item in a consistent fleet image library.
`;
