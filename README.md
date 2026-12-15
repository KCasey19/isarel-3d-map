# Israel in 3D

[Live map](https://kcasey19.github.io/isarel-3d-map/) · [Download for offline use](https://kcasey19.github.io/isarel-3d-map/Israel-3D.zip)

Explore the terrain of Israel, the West Bank, the Gaza Strip, the Golan Heights, western Jordan and parts of neighboring countries. The map includes the elevation grid, shaded terrain, place names, fonts and icons. Once downloaded, it works offline. Unzip the archive and open `index.html` in a recent browser.

## Controls

Use the language menu next to **Export** to choose English, Hebrew, Arabic, Traditional Chinese, Japanese, Spanish, French, German, Portuguese, Russian, Korean or Simplified Chinese. Your browser remembers the selection. Search accepts place names in all 12 languages, even offline.

| Action | Mouse or touch | Keyboard |
| --- | --- | --- |
| Tilt | Drag up toward eye level or down toward an overhead view | Up and down arrows |
| Rotate | Drag left or right | Left and right arrows |
| Zoom | Scroll at the cursor, pinch, or use the zoom buttons | + and − |
| Restore the initial view | Fit map | Home or 0 |

The compass restores north at the top. The camera stays outside the terrain at eye level. **Terrain height** defaults to 7×. Adjust it from 1× (true scale) to 22× to emphasize relief in the map and 3D exports.

Use **Export** to save a transparent PNG, textured GLB, printable STL or standalone HTML. The viewer and PNG have soft edges. GLB and STL files include a solid base.

## Development

The interface strings are in `src/messages.tsv` and map names are in `src/places.tsv`. The build checks each language column and all regional place names.

The published map is in `docs/`. Edit the template and rendering code in `src/`. The processed terrain meshes and texture are in `data/`.

To rebuild with Python 3.9+ and Node.js with npm, run

```sh
npm ci
npm run build
npm start
```

Visit [localhost on port 3000](http://127.0.0.1:3000/). Commit the rebuilt HTML and ZIP with any source changes on `main`.

## GitHub Pages

GitHub Pages serves the root of the `gh-pages` branch. To publish an update, copy the contents of `docs/` from the tested commit to the root of `gh-pages`, including `.nojekyll`, then commit and push that branch. Changes to `main` alone do not redeploy the site.

## Map data and attribution

- Elevation comes from [Mapzen Terrain Tiles](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) using USGS SRTM data. Sample spacing is approximately 625 m across the region and 400 m in the cutouts.
- The terrain colors use March 2022 MODIS Terra vegetation data from [NASA GIBS](https://www.earthdata.nasa.gov/eosdis/science-system-description/eosdis-components/gibs), with shaded relief and stylized water.
- Generalized geography comes from [Natural Earth](https://www.naturalearthdata.com/) at 1:10 million. Boundaries imply no position on sovereignty or final status.
- Place names and coordinates adapted from [GeoNames](https://www.geonames.org/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- The projection is azimuthal equidistant, centered at 31.45° N, 35° E.
- The page embeds Lucide icons, DM Sans and Fraunces along with their license notices.
