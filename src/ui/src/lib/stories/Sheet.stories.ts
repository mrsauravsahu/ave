import type { Meta, StoryObj } from '@storybook/sveltekit';
import SheetDemo from './SheetDemo.svelte';

/**
 * Sheet: the editor's tool sheet (Transform-style). Bottom sheet on a phone,
 * popover beside its button on a wide screen. Switch the viewport to Mobile
 * to see the phone layout.
 */
const meta = {
	title: 'Editor/Sheet',
	component: SheetDemo,
	argTypes: {
		buttonAt: { control: 'inline-radio', options: ['top', 'bottom'] }
	}
} satisfies Meta<typeof SheetDemo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const WithTabs: Story = { args: { withTabs: true, withFooter: false, buttonAt: 'bottom' } };
export const WithFooter: Story = { args: { withTabs: true, withFooter: true, buttonAt: 'bottom' } };
export const NoTabs: Story = { args: { withTabs: false, withFooter: false, buttonAt: 'bottom' } };
/** Button near the top: the sheet opens below it instead of above. */
export const OpensBelow: Story = { args: { withTabs: true, withFooter: false, buttonAt: 'top' } };
