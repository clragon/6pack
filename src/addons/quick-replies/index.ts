import type { Action } from '../../core/actions/types';
import type { SixpackAddon } from '../../core/addons/types';
import type {
  TicketResponseOption,
  TicketResponseProvider,
} from '../../core/tickets/providers';
import {
  appealContext,
  dmailContext,
  forumContext,
  ticketContext,
  type ReplyContext,
} from './context';
import { insertTemplate, targetField } from './insert';
import { openManager } from './manager';
import { mountStrip } from './strip';
import { substitute } from './variables';

const CONTEXTS = [ticketContext, appealContext, dmailContext, forumContext];

const onReplyPage = (): boolean =>
  /^\/tickets\/\d+/.test(location.pathname) ||
  /^\/appeals\/\d+/.test(location.pathname) ||
  location.pathname === '/dmails/new' ||
  /^\/forum_(topics|posts)\//.test(location.pathname);

const activeContext = (): ReplyContext | undefined =>
  CONTEXTS.find((c) => c.fields().length > 0);

function makeActions(context: ReplyContext): Action[] {
  const here = (): boolean => targetField(context) !== null;
  return [
    {
      id: `${context.id}.replies`,
      title: context.label,
      description: 'Insert a saved template',
      keywords: [
        'template',
        'templates',
        'response',
        'reply',
        'macro',
        'canned',
      ],
      weight: 1,
      when: here,
      submenu: () =>
        context.store.list().map(({ id, title, body }) => ({
          id: `${context.id}.replies.use:${id}`,
          title: title || '(untitled)',
          run: () => {
            const field = targetField(context);
            if (field) insertTemplate(context, field, body);
          },
        })),
    },
    {
      id: `${context.id}.replies.manage`,
      title: context.manageTitle,
      description: 'Edit, pin, import, or export your saved templates',
      keywords: ['manage', 'edit', 'new', 'pin', 'import', 'export'],
      get hidden() {
        return !here();
      },
      get weight() {
        return here() ? 0 : -1;
      },
      run: () => openManager(context),
    },
    {
      id: `${context.id}.replies.save`,
      title: 'Save as template',
      description: 'Turn what you wrote into a saved template',
      keywords: ['save', 'new', 'add', 'capture'],
      when: here,
      run: () => {
        const body = targetField(context)?.value.trim();
        openManager(context, body || undefined);
      },
    },
  ];
}

const provider: TicketResponseProvider = {
  id: 'quick-replies',
  list: (): TicketResponseOption[] =>
    ticketContext.store
      .list()
      .map((t) => ({ id: t.id, title: t.title || '(untitled)' })),
  compose: (optionId) => {
    const template = ticketContext.store.list().find((t) => t.id === optionId);
    return template ? substitute(template.body, ticketContext.variables) : null;
  },
};

export const quickRepliesAddon: SixpackAddon = {
  id: 'quick-replies',
  name: 'Quick Replies',
  description: 'Saved replies for tickets, appeals, dmails and forums.',
  when: onReplyPage,
  actions: CONTEXTS.flatMap(makeActions),
  ticketResponses: provider,
  setup: (ctx) => {
    let teardowns: (() => void)[] = [];
    ctx.whenReady(() => {
      const context = activeContext();
      if (!context) return;
      context.prepare?.();
      teardowns = context.fields().map((field) => mountStrip(context, field));
    });
    return () => teardowns.forEach((teardown) => teardown());
  },
};
