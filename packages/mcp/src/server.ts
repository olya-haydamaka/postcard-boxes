import { COMMANDS, projectLink, QUERIES, Session, type Actor } from '@boxes/commands';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { CallToolRequestSchema, ListToolsRequestSchema, type CallToolResult, type Tool } from '@modelcontextprotocol/sdk/types.js';
import { exportFiles } from './export.ts';

/**
 * The MCP face of the app. Every command and query of the catalogue is a tool with the same JSON Schema the UI's
 * forms use, so an agent can do exactly what a person can — no more, no less. Results repeat the evidence
 * (printed / simulated / derived) so untested territory is never presented as tested.
 */
export interface ServerOptions {
  readonly session?: Session;
  readonly version?: string;
}

const toolName = (name: string) => name.replace('.', '_');

type Schema = { type: 'object'; properties?: Record<string, unknown>; required?: string[] };

function withControls(schema: unknown): Tool['inputSchema'] {
  const s = schema as Schema;
  return {
    ...s,
    type: 'object',
    properties: {
      ...(s.properties ?? {}),
      dryRun: { type: 'boolean', description: 'Only report what would change (variants, problems); change nothing' },
      txn: { type: 'string', description: 'Group several steps into one undoable step by giving them the same id' },
    },
  } as Tool['inputSchema'];
}

export function createServer(opts: ServerOptions = {}): { server: Server; session: Session } {
  const session = opts.session ?? new Session();
  const version = opts.version ?? '0.0.0';
  const server = new Server(
    { name: 'postcard-boxes', version },
    {
      capabilities: { tools: {} },
      instructions:
        'Design 3D-printable boxes that lock together. Typical flow: drawer_fit (or space_set free) → box_place / box_move / box_lock / tray_resize → layout_get, bom_get, plan_render → export_files, and project_link to hand the result to the person (it opens in the app). Positions are mm, y grows to the front; boxes snap to unit rows and neighbours. Variants and 180° turns are always derived from the layout. Report evidence honestly: only "printed" parts were printed and tested; the rest is checked in software only.',
    },
  );
  const actor = (): Actor => ({ kind: 'agent', name: server.getClientVersion()?.name ?? 'agent' });
  const text = (value: unknown, isError = false): CallToolResult => ({
    content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 1) }],
    ...(isError ? { isError: true } : {}),
  });

  const tools: Tool[] = [
    ...COMMANDS.map((c) => ({ name: toolName(c.name), title: c.title, description: c.description, inputSchema: withControls(c.args) })),
    { name: 'history_undo', title: 'Undo', description: 'Undo your own last step (or transaction). You cannot undo steps the person made.', inputSchema: { type: 'object', properties: {} } },
    { name: 'history_redo', title: 'Redo', description: 'Redo the last undone step.', inputSchema: { type: 'object', properties: {} } },
    ...QUERIES.map((q) => ({ name: toolName(q.name), title: q.title, description: q.description, inputSchema: q.args as Tool['inputSchema'], annotations: { readOnlyHint: true } })),
    { name: 'history_list', title: 'History', description: 'Every step so far, with who made it (the person or an agent).', inputSchema: { type: 'object', properties: {} }, annotations: { readOnlyHint: true } },
    {
      name: 'export_files',
      title: 'Export print files',
      description:
        'Write the print files of the current layout to a folder: one STL per variant file, postcard-boxes.3mf (the whole set for a slicer, with every copy), README.txt (print list, settings, assembly, what is untested), plan.svg (which file goes where), bom.csv, project.json. Give files to write only some parts (STL names as in bom_get). Refused while the layout has errors.',
      inputSchema: {
        type: 'object',
        properties: {
          dir: { type: 'string', description: 'Folder to write into (created if missing); ~ is the home folder' },
          files: { type: 'array', items: { type: 'string' }, description: 'Only these parts, by STL file name (default: all)' },
        },
        required: ['dir'],
      },
    },
    {
      name: 'project_link',
      title: 'Link to the project',
      description: 'A link that opens this project in the app (postcard-boxes.haydamaka.com), for the person to look at, change and print. The whole project is in the link; nothing is stored on a server.',
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: true },
    },
  ];

  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));
  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    const name = req.params.name;
    const args = (req.params.arguments ?? {}) as Record<string, unknown>;
    try {
      const cmd = COMMANDS.find((c) => toolName(c.name) === name);
      if (cmd || name === 'history_undo' || name === 'history_redo') {
        const { dryRun, txn, ...rest } = args;
        const r = session.dispatch({
          name: cmd ? cmd.name : name.replace('_', '.'),
          args: rest,
          actor: actor(),
          ...(typeof txn === 'string' ? { txn } : {}),
          ...(dryRun === true ? { dryRun: true } : {}),
        });
        return text(r, !r.ok);
      }
      if (name === 'history_list') return text(session.query('history.list'));
      const q = QUERIES.find((x) => toolName(x.name) === name);
      if (q) {
        const r = session.query(q.name, args);
        return q.name === 'plan.render' ? text((r as { svg: string }).svg) : text(r);
      }
      if (name === 'export_files') {
        const files = Array.isArray(args['files']) ? args['files'].map(String) : undefined;
        return text(await exportFiles(session, args['dir'], version, files));
      }
      if (name === 'project_link') return text({ url: await projectLink(session.project) });
      return text(`unknown tool ${name}`, true);
    } catch (e) {
      return text(e instanceof Error ? e.message : String(e), true);
    }
  });
  return { server, session };
}
