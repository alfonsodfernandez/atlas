import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AtlasConfigSchema,
  buildSyntheticTimelineInputs,
  ingestTimelineFiles,
  SYNTHETIC_DEFAULT_CONFIG,
  type AtlasConfigInput,
  type IngestResult,
  type InputFile,
} from '@atlas/timeline-parser';
import { loadOfflineGeocoder } from './lib/load-geo';

const DEFAULT_OUT = 'public/data/atlas.json';
const SYNTHETIC_GENERATED_AT = '2026-06-30';
const SYNTHETIC_NOTICE =
  'Datos sintéticos inventados para desarrollo; no representan el historial personal de Alfonso.';

interface ParsedArgs {
  inputPath: string | null;
  synthetic: boolean;
  configPath: string | null;
  outPath: string;
  dryRun: boolean;
  help: boolean;
}

function parseCliArgs(argv: readonly string[]): ParsedArgs {
  const parsed: ParsedArgs = {
    inputPath: null,
    synthetic: false,
    configPath: null,
    outPath: DEFAULT_OUT,
    dryRun: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === '--help' || arg === '-h') {
      parsed.help = true;
    } else if (arg === '--synthetic') {
      parsed.synthetic = true;
    } else if (arg === '--dry-run') {
      parsed.dryRun = true;
    } else if (arg === '--config') {
      const next = argv[i + 1];
      if (!next) throw new Error('Falta la ruta después de --config.');
      parsed.configPath = next;
      i += 1;
    } else if (arg === '--out') {
      const next = argv[i + 1];
      if (!next) throw new Error('Falta la ruta después de --out.');
      parsed.outPath = next;
      i += 1;
    } else if (arg.startsWith('-')) {
      throw new Error(`Opción no reconocida: ${arg}`);
    } else if (!parsed.inputPath) {
      parsed.inputPath = arg;
    } else {
      throw new Error(`Argumento inesperado: ${arg}`);
    }
  }

  if (!parsed.inputPath && !parsed.synthetic && !parsed.help) {
    parsed.synthetic = true;
  }
  return parsed;
}

function collectInputFiles(targetPath: string): InputFile[] {
  const abs = resolve(targetPath);
  const stats = statSync(abs);
  if (stats.isFile()) {
    return [{ name: targetPath, bytes: readFileSync(abs) }];
  }
  if (!stats.isDirectory()) {
    throw new Error(`La ruta no es un fichero ni un directorio: ${targetPath}`);
  }
  const files: InputFile[] = [];
  const walk = (dir: string) => {
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && /\.(?:json|zip)$/i.test(entry.name)) {
        files.push({
          name: relative(abs, full).replaceAll('\\', '/'),
          bytes: readFileSync(full),
        });
      }
    }
  };
  walk(abs);
  return files;
}

function loadConfig(parsed: ParsedArgs): AtlasConfigInput {
  if (parsed.configPath) {
    const raw = readFileSync(resolve(parsed.configPath), 'utf8');
    return AtlasConfigSchema.parse(JSON.parse(raw) as unknown);
  }
  if (parsed.synthetic) {
    return SYNTHETIC_DEFAULT_CONFIG;
  }
  if (existsSync('atlas.config.json')) {
    const raw = readFileSync('atlas.config.json', 'utf8');
    return AtlasConfigSchema.parse(JSON.parse(raw) as unknown);
  }
  if (existsSync('atlas.config.example.json')) {
    const raw = readFileSync('atlas.config.example.json', 'utf8');
    return AtlasConfigSchema.parse(JSON.parse(raw) as unknown);
  }
  return {};
}

function printUsage(write: (line: string) => void): void {
  write(
    'Uso: npm run ingest -- [ruta] [--synthetic] [--config <ruta>] [--out <ruta>] [--dry-run]',
  );
  write('');
  write(
    '  ruta          Fichero .json, .zip o directorio con exportaciones de Timeline.',
  );
  write(
    '  --synthetic   Genera y procesa el historial ficticio reproducible (por defecto si no hay ruta).',
  );
  write(
    '  --config      Ruta a un archivo JSON de configuración y zonas de exclusión.',
  );
  write(`  --out         Ruta de salida saneada (por defecto ${DEFAULT_OUT}).`);
  write(
    '  --dry-run     Ejecuta el pipeline e imprime el informe sin escribir disco.',
  );
}

function printReport(
  result: IngestResult,
  synthetic: boolean,
  outPath: string,
  dryRun: boolean,
  write: (line: string) => void,
): void {
  const { stats, report, data } = result;
  write(
    synthetic
      ? 'ATLAS ingest — modo SINTÉTICO (datos ficticios reproducibles)'
      : 'ATLAS ingest — procesamiento local offline',
  );
  write(
    `Fuentes: ${stats.filesProcessed} procesadas, ${stats.filesIgnored} ignoradas.`,
  );
  for (const src of result.sources) {
    write(
      `  - ${src.filename} [${src.kind}]: ${src.visits} visitas, ${src.activities} actividades`,
    );
  }
  write(
    `Fusión: ${stats.rawVisits} visitas brutas (${stats.dedupedVisits} duplicadas), ${stats.rawActivities} actividades (${stats.dedupedActivities} duplicadas).`,
  );
  write(
    `Resultado: ${stats.countries} países, ${stats.cities} ciudades, ${stats.trips} viajes, ${stats.flights} vuelos, ${stats.groundLegs} trayectos terrestres.`,
  );
  write('');
  write('Informe de privacidad local:');
  write(`  - Precisión espacial: ${report.precision}`);
  write(`  - Precisión temporal: ${report.datePrecision}`);
  write(`  - Zonas de exclusión aplicadas: ${report.exclusionZonesCount}`);
  write(`  - Visitas excluidas: ${report.excludedVisitsCount}`);
  write(`  - Actividades locales excluidas: ${report.excludedActivitiesCount}`);
  write(`  - Waypoints eliminados: ${report.strippedWaypointsCount}`);
  write(`  - Registros wifiScan descartados: ${report.discardedWifiScans}`);
  write(`  - Registros brutos descartados: ${report.discardedRawRecords}`);
  write(
    `  - Candidatos casa/trabajo detectados: ${report.homeWorkCandidates.length} (${report.uncoveredHomeWorkCount} sin zona de exclusión)`,
  );
  for (const candidate of report.homeWorkCandidates) {
    const label = candidate.role === 'home' ? 'casa' : 'trabajo';
    const status = candidate.coveredByExclusion ? 'cubierto' : 'SIN CUBRIR';
    const origin = candidate.fromProfile ? 'perfil' : 'heurística';
    write(
      `    * [${status}] posible ${label} (${origin}, ${candidate.nightsOrSessions} observaciones)`,
    );
  }
  if (report.uncoveredHomeWorkCount > 0) {
    write(
      '  AVISO: añade zonas de exclusión en tu atlas.config.json local antes de publicar.',
    );
  }
  for (const warning of result.warnings) {
    write(`  AVISO: ${warning}`);
  }
  if (dryRun) {
    write(
      `Modo --dry-run: no se escribió ${outPath} (esquema v${data.schemaVersion} validado).`,
    );
  } else {
    write(`Salida validada escrita en ${outPath}.`);
  }
}

export async function runIngestCli(
  argv: readonly string[],
  io: { write?: (line: string) => void } = {},
): Promise<IngestResult | null> {
  const write =
    io.write ?? ((line: string) => process.stdout.write(`${line}\n`));
  const parsed = parseCliArgs(argv);
  if (parsed.help) {
    printUsage(write);
    return null;
  }

  const geocoder = loadOfflineGeocoder();
  const config = loadConfig(parsed);
  const files = parsed.synthetic
    ? buildSyntheticTimelineInputs()
    : collectInputFiles(parsed.inputPath!);

  if (files.length === 0) {
    throw new Error('No se encontraron archivos .json ni .zip para procesar.');
  }

  const result = await ingestTimelineFiles(files, {
    geocoder,
    config,
    synthetic: parsed.synthetic,
    ...(parsed.synthetic
      ? {
          generatedAt: SYNTHETIC_GENERATED_AT,
          notice: SYNTHETIC_NOTICE,
        }
      : {}),
  });

  if (!parsed.dryRun) {
    const outAbs = resolve(parsed.outPath);
    mkdirSync(dirname(outAbs), { recursive: true });
    writeFileSync(outAbs, `${JSON.stringify(result.data, null, 2)}\n`, 'utf8');
  }

  printReport(result, parsed.synthetic, parsed.outPath, parsed.dryRun, write);
  return result;
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  runIngestCli(process.argv.slice(2)).catch((error: unknown) => {
    const message =
      error instanceof Error ? error.message : 'Error inesperado en ingest.';
    process.stderr.write(`Error: ${message}\n`);
    process.exitCode = 1;
  });
}
