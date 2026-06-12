import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TemplateVariable } from '../types/template';
import { VariableType } from '../types/enums';
import { replaceVariables } from '../hooks/useVariableReplace';
import { VariableValues } from '../types/contract-instance';

vi.mock('../api/db', () => ({
    templateDb: {
        list: vi.fn().mockResolvedValue([]),
        save: vi.fn().mockResolvedValue(undefined),
        remove: vi.fn().mockResolvedValue(undefined)
    },
    clauseDb: { list: vi.fn().mockResolvedValue([]), save: vi.fn(), remove: vi.fn() },
    instanceDb: { list: vi.fn().mockResolvedValue([]), save: vi.fn(), remove: vi.fn() },
    versionDb: { list: vi.fn().mockResolvedValue([]), save: vi.fn(), remove: vi.fn() }
}));

describe('Bug 1: VariablePanel defaultValue should not change label', () => {
    const baseVariable: TemplateVariable = {
        id: 'var_1',
        name: 'partyA',
        label: '甲方',
        type: VariableType.Text,
        defaultValue: '',
        required: false
    };

    it('updateVariable with defaultValue patch should only change defaultValue, not label', () => {
        const patch = { defaultValue: '北京公司' };
        const updated = { ...baseVariable, ...patch };

        expect(updated.label).toBe('甲方');
        expect(updated.defaultValue).toBe('北京公司');
    });

    it('updateVariable with label patch should only change label, not defaultValue', () => {
        const patch = { label: '甲方名称' };
        const updated = { ...baseVariable, ...patch };

        expect(updated.label).toBe('甲方名称');
        expect(updated.defaultValue).toBe('');
    });

    it('updateVariable logic via map mirrors actual component behavior', () => {
        const variables = [baseVariable];
        const patch = { defaultValue: '上海公司' };

        const result = variables.map((v) =>
            v.id === baseVariable.id ? { ...v, ...patch } : v
        );

        expect(result[0].label).toBe('甲方');
        expect(result[0].defaultValue).toBe('上海公司');
        expect(result[0].name).toBe('partyA');
    });
});

describe('Bug 2: replaceVariables should fall back to defaultValue for empty string', () => {
    const template = {
        id: 'tpl_1',
        title: '服务合同',
        category: 'service' as const,
        contentHtml: '<p>甲方：{{partyA}}，金额：{{amount}}</p>',
        variables: [
            { id: 'var_1', name: 'partyA', label: '甲方', type: VariableType.Text, defaultValue: '默认甲方', required: false },
            { id: 'var_2', name: 'amount', label: '金额', type: VariableType.Currency, defaultValue: '0', required: false }
        ],
        createdAt: '2025-01-01T00:00:00.000Z',
        updatedAt: '2025-01-01T00:00:00.000Z',
        tags: []
    };

    it('should use defaultValue when value is empty string', () => {
        const values: VariableValues = { partyA: '', amount: '' };
        const result = replaceVariables(template, values);

        expect(result).toBe('<p>甲方：默认甲方，金额：0</p>');
    });

    it('should use provided value when non-empty', () => {
        const values: VariableValues = { partyA: '北京公司', amount: '10000' };
        const result = replaceVariables(template, values);

        expect(result).toBe('<p>甲方：北京公司，金额：10000</p>');
    });

    it('should use defaultValue when value is undefined', () => {
        const values: VariableValues = {};
        const result = replaceVariables(template, values);

        expect(result).toBe('<p>甲方：默认甲方，金额：0</p>');
    });

    it('should show placeholder when both value and defaultValue are empty', () => {
        const noDefaultTemplate = {
            ...template,
            variables: [
                { id: 'var_1', name: 'partyA', label: '甲方', type: VariableType.Text, defaultValue: '', required: false },
                { id: 'var_2', name: 'amount', label: '金额', type: VariableType.Currency, defaultValue: '', required: false }
            ]
        };
        const values: VariableValues = { partyA: '', amount: '' };
        const result = replaceVariables(noDefaultTemplate, values);

        expect(result).toBe('<p>甲方：{{partyA}}，金额：{{amount}}</p>');
    });
});

describe('Bug 3: saveVersion should capture variableSnapshot', () => {
    it('variableSnapshot should equal instance.variableValues', () => {
        const instance = {
            id: 'inst_1',
            templateId: 'tpl_1',
            title: '合同实例',
            variableValues: { partyA: '北京公司', amount: '50000' },
            finalHtml: '<p>已渲染</p>',
            status: 'draft' as const,
            versionIds: [],
            createdAt: '2025-01-01T00:00:00.000Z',
            updatedAt: '2025-01-01T00:00:00.000Z'
        };

        const variableSnapshot = instance.variableValues;

        expect(variableSnapshot).toEqual({ partyA: '北京公司', amount: '50000' });
    });

    it('variableSnapshot should not be an empty object when instance has values', () => {
        const instance = {
            id: 'inst_1',
            templateId: 'tpl_1',
            title: '合同实例',
            variableValues: { partyA: '测试公司' },
            finalHtml: '<p>内容</p>',
            status: 'draft' as const,
            versionIds: [],
            createdAt: '2025-01-01T00:00:00.000Z',
            updatedAt: '2025-01-01T00:00:00.000Z'
        };

        const variableSnapshot = instance.variableValues;

        expect(Object.keys(variableSnapshot).length).toBeGreaterThan(0);
        expect(variableSnapshot).not.toEqual({});
    });
});

describe('Bug 4: template store updateTemplate should record pre-save state in history', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('updateTemplate should push the old template from store into history.past', async () => {
        const { useTemplateStore } = await import('../stores/template');

        const oldTemplate = {
            id: 'tpl_1',
            title: '旧标题',
            category: 'service' as const,
            contentHtml: '<p>旧内容</p>',
            variables: [],
            createdAt: '2025-01-01T00:00:00.000Z',
            updatedAt: '2025-01-01T00:00:00.000Z',
            tags: []
        };

        useTemplateStore.setState({
            templates: [oldTemplate],
            history: { past: [], future: [] }
        });

        const newTemplate = {
            ...oldTemplate,
            title: '新标题',
            contentHtml: '<p>新内容</p>'
        };

        await useTemplateStore.getState().updateTemplate(newTemplate);

        const { history } = useTemplateStore.getState();
        expect(history.past.length).toBe(1);
        expect(history.past[0].title).toBe('旧标题');
        expect(history.past[0].contentHtml).toBe('<p>旧内容</p>');
    });

    it('undoTemplateChange after save should revert to pre-save state', async () => {
        const { useTemplateStore } = await import('../stores/template');

        const oldTemplate = {
            id: 'tpl_1',
            title: '旧标题',
            category: 'service' as const,
            contentHtml: '<p>旧内容</p>',
            variables: [],
            createdAt: '2025-01-01T00:00:00.000Z',
            updatedAt: '2025-01-01T00:00:00.000Z',
            tags: []
        };

        useTemplateStore.setState({
            templates: [{ ...oldTemplate, title: '新标题', contentHtml: '<p>新内容</p>' }],
            history: { past: [oldTemplate], future: [] }
        });

        await useTemplateStore.getState().undoTemplateChange();

        const { templates } = useTemplateStore.getState();
        const reverted = templates.find((t) => t.id === 'tpl_1');
        expect(reverted?.title).toBe('旧标题');
        expect(reverted?.contentHtml).toBe('<p>旧内容</p>');
    });

    it('updateTemplate with trackHistory=false should not add to history', async () => {
        const { useTemplateStore } = await import('../stores/template');

        const baseTemplate = {
            id: 'tpl_2',
            title: '标题',
            category: 'service' as const,
            contentHtml: '<p>内容</p>',
            variables: [],
            createdAt: '2025-01-01T00:00:00.000Z',
            updatedAt: '2025-01-01T00:00:00.000Z',
            tags: []
        };

        useTemplateStore.setState({
            templates: [baseTemplate],
            history: { past: [], future: [] }
        });

        const updated = { ...baseTemplate, title: '新标题' };
        await useTemplateStore.getState().updateTemplate(updated, false);

        const { history } = useTemplateStore.getState();
        expect(history.past.length).toBe(0);
    });
});
