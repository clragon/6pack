import { createStore, type ReplyStore } from './store';
import { currentTopicId, resolveTopicCreator } from '../../site/forum';
import {
  seedAppealReplies,
  seedDmailReplies,
  seedForumReplies,
  seedTicketReplies,
} from './seeds';
import {
  APPEAL_VARIABLES,
  DMAIL_VARIABLES,
  FORUM_VARIABLES,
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
  prepare?: () => void;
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

export const forumContext: ReplyContext = {
  id: 'forum',
  label: 'Quick forum posts',
  manageTitle: 'Manage quick forum posts',
  addLabel: 'New post',
  emptyHint: 'Select a template, or add a new one.',
  bodyPlaceholder: 'Body. Click a variable below to insert it.',
  store: createStore('sp.quick-replies.forum', seedForumReplies),
  variables: FORUM_VARIABLES,
  fields: () =>
    all(
      [
        "form.new_forum_post textarea[name='forum_post[body]']",
        "form.edit_forum_post textarea[name='forum_post[body]']",
        "form.edit_forum_topic textarea[name='forum_topic[original_post_attributes][body]']",
      ].join(', '),
    ),
  prepare: () => {
    const topicId = currentTopicId();
    if (topicId) void resolveTopicCreator(topicId);
  },
};
