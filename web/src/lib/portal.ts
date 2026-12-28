// Moves an element to the end of the page.
//
// A dialog that opens from inside a form must not be a part of that form: the Enter key
// in one of its fields would send the form around it. Use it as `{@attach portal}`.

import type { Attachment } from 'svelte/attachments';

export const portal: Attachment<HTMLElement> = (node) => {
  document.body.append(node);
  return () => node.remove();
};
