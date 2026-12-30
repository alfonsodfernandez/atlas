export const texts = {
  es: {
    brand: 'Atlas, volver al globo',
    pageTitle: 'Atlas · Explorador de viajes',
    skip: 'Saltar al globo',
    globeLabel: 'Globo terráqueo 3D',
    canvasLabel: 'Globo terráqueo 3D de Atlas',
    globeInstructions:
      'Arrastra para girar, usa la rueda o un pellizco para acercarte. Con el globo enfocado, las flechas giran la vista, + y − cambian la distancia, V vuelos, G terrestre, C ciudades, F fronteras, T inclinar e Inicio vuelve al principio. Tab permite salir del globo.',
    controlsLabel: 'Controles del globo',
    layersLabel: 'Capas del mapa',
    home: 'Vista inicial',
    zoomIn: 'Acercar',
    zoomOut: 'Alejar',
    tilt: 'Cambiar inclinación',
    rotation: 'Rotación automática',
    borders: 'Fronteras',
    flights: 'Vuelos',
    ground: 'Terrestre',
    cities: 'Ciudades',
    help: 'Ayuda',
    privacy: 'Privacidad',
    accessible: 'Vista accesible',
    close: 'Cerrar ventana',
    closeDetail: 'Cerrar detalle',
    back: 'Volver a Ayuda',
    retry: 'Volver a intentar',
    reducedMotion: 'Rotación pausada por tu preferencia de movimiento reducido',
    tooltips: {
      home: 'Volver a la vista inicial · Inicio',
      zoomIn: 'Acercar · +',
      zoomOut: 'Alejar · −',
      tilt: 'Cambiar inclinación · T',
      pauseRotation: 'Pausar rotación · Espacio',
      playRotation: 'Activar rotación · Espacio',
      hideBorders: 'Ocultar fronteras · F',
      showBorders: 'Mostrar fronteras · F',
      hideFlights: 'Ocultar vuelos · V',
      showFlights: 'Mostrar vuelos · V',
      hideGround: 'Ocultar trayectos terrestres · G',
      showGround: 'Mostrar trayectos terrestres · G',
      hideCities: 'Ocultar ciudades · C',
      showCities: 'Mostrar ciudades · C',
      help: 'Ayuda y privacidad · ?',
      stats: 'Ver resumen del atlas',
    },
    keyboardHint:
      'Flechas · +/− zoom · V vuelos · G terrestre · C ciudades · F fronteras',
    attributionsLabel: 'Fuentes de los datos y la cartografía',
    cartographyCredit: 'Natural Earth',
    cartographyNote: 'Cartografía simplificada',
    citiesCredit: 'GeoNames',
    status: {
      loading: 'Preparando el globo',
      ready: 'Globo listo para explorar',
      error: 'El globo no está disponible',
    },
    error: {
      title: 'No se ha podido abrir el globo.',
      description: 'Vuelve a intentarlo o consulta la vista accesible.',
    },
    errors: {
      webgl:
        'El globo necesita WebGL 2. Puedes reintentarlo o consultar la vista accesible.',
      mapLoad: 'No se pudo cargar el mapa. Puedes volver a intentarlo.',
      dataLoad:
        'No se pudo cargar el archivo de datos. Se muestra el globo base.',
      detailUnavailable:
        'El detalle adicional no está disponible. Se mantiene el mapa base.',
      contextLost:
        'Se ha interrumpido el renderizado. Puedes volver a intentarlo.',
      contextRestore:
        'No se pudo recuperar el renderizado. Puedes volver a intentarlo.',
      render: 'No se pudo dibujar el planeta. Puedes volver a intentarlo.',
    },
    dataset: {
      loading: 'Cargando datos',
      title: 'Resumen del atlas',
      syntheticBadge: 'Sintético',
      syntheticNotice:
        'Datos sintéticos inventados para desarrollo; no representan el historial personal de Alfonso.',
      toggleChoropleth: 'Colorear países por días',
      toggleChoroplethDesc:
        'Aplica la escala de terracota según los días visitados en cada país.',
      countriesUnit: 'países',
      citiesUnit: 'ciudades',
      tripsUnit: 'viajes',
      flightsUnit: 'vuelos',
      daysUnit: 'días',
      rangeLabel: 'Periodo',
      distanceLabel: 'Distancia aérea',
      groundDistanceLabel: 'Distancia terrestre',
      countriesHeading: 'Países en este atlas',
      legendLess: 'Menos',
      legendMore: 'Más días',
      jumpPrefix: 'Ver',
      baseBadge: 'Base',
      clusterExpand: 'Agrupación ampliada',
    },
    detail: {
      regionLabel: 'Detalle del lugar',
      days: 'Días',
      cities: 'Ciudades',
      visits: 'Visitas',
      period: 'Periodo',
      citiesHeading: 'Ciudades visitadas',
      tripsHeading: 'Viajes relacionados',
      connectionsHeading: 'Conexiones',
      flightsLabel: 'Vuelos',
      groundLabel: 'Terrestre',
      noTrips: 'Sin viajes registrados fuera de la base.',
      noConnections: 'Sin conexiones registradas.',
      backToCountry: 'Volver a',
    },
    continents: {
      EU: 'Europa',
      AS: 'Asia',
      NA: 'América del Norte',
      SA: 'América del Sur',
      AF: 'África',
      OC: 'Oceanía',
      AN: 'Antártida',
    },
    modes: {
      flight: 'Vuelo',
      train: 'Tren',
      bus: 'Autobús',
      car: 'Coche',
      taxi: 'Taxi',
      ferry: 'Ferri',
      cycling: 'Bici',
      walking: 'A pie',
      other: 'Otro',
    },
    helpDialog: {
      title: 'Cómo explorar',
      intro:
        'El globo se mueve despacio y se detiene al tocarlo. Selecciona un país o una ciudad para ver sus fechas, viajes y conexiones.',
      items: [
        {
          title: 'Ratón',
          description:
            'Arrastra para girar, haz doble clic o usa la rueda para acercarte. Pulsa un país, una ciudad o una agrupación para inspeccionarla.',
        },
        {
          title: 'Pantalla táctil',
          description:
            'Gira con un dedo. Pellizca para acercarte o arrastra con dos dedos para inclinar.',
        },
        {
          title: 'Teclado',
          description:
            'Flechas, + y −, V (vuelos), G (terrestre), C (ciudades), F (fronteras), T (inclinar), Espacio (rotación), Esc (cerrar detalle) e Inicio. ? abre esta ayuda.',
        },
      ],
    },
    privacyDialog: {
      title: 'Tu historial se queda contigo',
      intro:
        'Esta vista carga únicamente public/data/atlas.json, un archivo agregado y saneado. El dataset actual es sintético e inventado.',
      items: [
        {
          title: 'Datos saneados',
          description:
            'Precisión de ciudad por defecto, fechas sin horas exactas, zonas de exclusión para casa y trabajo, y sin trazas GPS detalladas ni escaneos Wi-Fi.',
        },
        {
          title: 'Procesamiento local',
          description:
            'Para procesar tu exportación de Timeline en tu ordenador usa npm run ingest -- &lt;ruta&gt; con tu archivo de configuración privado atlas.config.json (ignorado por Git).',
        },
      ],
    },
    accessibleDialog: {
      title: 'Otra forma de explorar',
      intro:
        'Recorre todos los países y ciudades visitados desde esta lista accesible, sin necesidad de manipular el globo 3D.',
      statusLabel: 'Explorador',
      layersLabel: 'Capas activas',
      datasetLabel: 'Origen de datos',
      motionLabel: 'Movimiento',
      motionActive: 'Rotación suave activada',
      motionPaused: 'Rotación pausada',
      placesHeading: 'Países y ciudades',
      emptyPlaces: 'Aún no hay lugares cargados.',
      openSummary: 'Abrir resumen del atlas',
      openPlace: 'Ver',
    },
  },
} as const;
export const copy = texts.es;
