// Project-level settings. Edit here; no need to touch app.js.
window.MARS_CONFIG = {
  // Sun direction used for the hillshade (degrees; azimuth clockwise from north).
  sun: { azimuth: 315, altitude: 32 },

  // Route verdict: CAUTION if the smallest "time to get home" margin drops below this.
  cautionMarginMin: 30,

  // Slopes above this (degrees) are drawn orange in the profile and counted as "steep".
  steepWarnDeg: 15,

  // Starting values for the parameter sliders. Every one of these is an ASSUMPTION
  // the crew/planners must set; they are not NASA standards.
  defaults: {
    maxSlope: 20,
    rockBuffer: 1,
    suitFactor: 0.4,
    softPenalty: 2,
    evaHours: 8,
    workMin: 25,
    loop: true,
    doseRate: 0.64,   // mSv/day - approximate GCR dose equivalent measured on the surface by MSL RAD; verify before citing
    speFactor: 1
  },

  // NASA resources shown in the side panel and in stop popups.
  links: {
    marsTrek: 'https://trek.nasa.gov/mars/',
    usgsMap: 'https://astrogeology-usgs.hub.arcgis.com/pages/interactive-maps-mars',
    rawImages: 'https://mars.nasa.gov/mars2020/multimedia/raw-images/',
    curiosityRoute: 'https://science.nasa.gov/resource/curiositys-proposed-path-up-mount-sharp/'
  }
};
