import { createStore, type ReplyStore } from './store';
import {
  seedAppealReplies,
  seedDmailReplies,
  seedTicketReplies,
} from './seeds';
import {
  APPEAL_VARIABLES,
  DMAIL_VARIABLES,
  TICKET_VARIABLES,
  type TemplateVariable,
} from './variables';

export interface ReplyContext {
  id: string;
  label: string;
  manageTitle: string;
  addLabel: string;
  emptyHint: string;
  bodyPlaceholder: string;
  store: ReplyStore;
  variables: TemplateVariable[];
  fields: () => HTMLTextAreaElement[];
}

const all = (selector: string): HTMLTextAreaElement[] => [
  ...document.querySelectorAll<HTMLTextAreaElement>(selector),
];

export const ticketContext: ReplyContext = {
  id: 'ticket',
  label: 'Quick replies',
  manageTitle: 'Manage quick replies',
  addLabel: 'New reply',
  emptyHint: 'Select a reply, or add a new one.',
  bodyPlaceholder: 'Body. Click a variable below to insert it.',
  store: createStore('sp.quick-replies.ticket', seedTicketReplies),
  variables: TICKET_VARIABLES,
  fields: () => all("textarea[name='ticket[response]']"),
};

export const appealContext: ReplyContext = {
  id: 'appeal',
  label: 'Quick appeals',
  manageTitle: 'Manage quick appeals',
  addLabel: 'New reply',
  emptyHint: 'Select a reply, or add a new one.',
  bodyPlaceholder: 'Body. Click a variable below to insert it.',
  store: createStore('sp.quick-replies.appeal', seedAppealReplies),
  variables: APPEAL_VARIABLES,
  fields: () => all("textarea[name='appeal[response]']"),
};

export const dmailContext: ReplyContext = {
  id: 'dmail',
  label: 'Quick dmails',
  manageTitle: 'Manage quick dmails',
  addLabel: 'New dmail',
  emptyHint: 'Select a template, or add a new one.',
  bodyPlaceholder: 'Body. Click a variable below to insert it.',
  store: createStore('sp.quick-replies.dmail', seedDmailReplies),
  variables: DMAIL_VARIABLES,
  fields: () => all("form.new_dmail textarea[name='dmail[body]']"),
};
