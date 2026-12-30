import type { Meta, StoryObj } from '@storybook/sveltekit';
import TextStyleSheetDemo from './TextStyleSheetDemo.svelte';

/**
 * TextStyleSheet: font, size, outline and box for the subtitles or a text
 * layer, in a Sheet. The sample line above follows every change.
 */
const meta = {
	title: 'Editor/TextStyleSheet',
	component: TextStyleSheetDemo,
	argTypes: {
		tab: { control: 'inline-radio', options: ['font', 'size', 'outline', 'box'] }
	}
} satisfies Meta<typeof TextStyleSheetDemo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Subtitles: Story = { args: { what: 'subtitles', withColour: false, tab: 'font' } };
/** A text layer also has a colour. */
export const TextLayer: Story = { args: { what: 'text', withColour: true, tab: 'font' } };
export const Size: Story = { args: { what: 'subtitles', tab: 'size' } };
export const Outline: Story = { args: { what: 'subtitles', tab: 'outline' } };
export const Box: Story = { args: { what: 'subtitles', tab: 'box' } };
