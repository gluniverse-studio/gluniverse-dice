//settings shared by DiceSystem and DiceMaterial
export class DiceSettings {

    //setting scoping is currently useless as there's no good way for the user to set a "local" setting if they are not using this dice set
    //keeping this for future use
    static SETTING_SCOPE = {
        LOCAL: 0, // User specific settings that is not shared with other players
        SHARED: 1 // User specific settings that is shared with other players
    }

    static SETTING_TYPE = {
        BOOLEAN: "boolean",
        SELECT: "select",
        COLOR: "color",
        FILE: "file",
        RANGE: "range",
        STRING: "string"
    }

    static SETTING_FORMATING = {
        SEPARATOR: "separator",
        HTML: "html"
    }

    constructor() {
        this._settings = [];
    }

    get settings() {
        const objValues = Object.values(DiceSettings.SETTING_TYPE);
        return this._settings.filter((setting) => objValues.includes(setting.type));
    }

    /**
     * Used by all the addSetting methods below.
     * @param {string} type - a SETTING_TYPE or SETTING_FORMATING value
     * @param {string|null} id - key of the value in the saved settings. null for a separator or HTML
     * @param {string} name - label in the settings dialog. For HTML, the HTML itself
     * @param {number} scope - a SETTING_SCOPE value, see the note at the top
     * @param {any} defaultValue - used until the player changes it
     * @param {Object} [additionalProperties={}] - extra fields kept on the setting, ex: min, max and step of a range
     */
    _createSetting(type, id, name, scope, defaultValue, additionalProperties = {}) {
        //field checks
        if (!Object.values(DiceSettings.SETTING_TYPE).includes(type) && !Object.values(DiceSettings.SETTING_FORMATING).includes(type)) {
            throw new Error(`[DiceSystem._createSetting] Invalid setting type: ${type}`);
        }

        if (!Object.values(DiceSettings.SETTING_SCOPE).includes(scope) && !Object.values(DiceSettings.SETTING_SCOPE).includes(scope)) {
            throw new Error(`[DiceSystem._createSetting] Invalid setting scope: ${scope}`);
        }

        if (DiceSettings.SETTING_TYPE.hasOwnProperty(type)) {
            if (!id) {
                throw new Error(`[DiceSystem._createSetting] Invalid setting id: ${id}`);
            }

            if (!name) {
                throw new Error(`[DiceSystem._createSetting] Invalid setting name: ${name}`);
            }
        }

        this._settings.push({
            type,
            id,
            name,
            defaultValue,
            scope: scope,
            ...additionalProperties
        });
    }

    /**
     * A title between two groups of settings, or a line if there's no name.
     * @param {Object} args
     * @param {string} [args.name=""] - the title
     */
    addSettingSeparator({ name = "", showIf } = {}) {
        this._createSetting("separator", null, name, DiceSettings.SETTING_SCOPE.LOCAL, null, { showIf });
    }

    addSettingHTML({ name, showIf }) {
        this._createSetting("html", null, name, DiceSettings.SETTING_SCOPE.LOCAL, null, { showIf });
    }

    /**
     * A checkbox.
     * @param {Object} args
     * @param {string} args.id - key of the value in the saved settings, ex: "glow"
     * @param {string} args.name - label in the settings dialog, can be a localization key
     * @param {boolean} [args.defaultValue=false]
     */
    addSettingBoolean({ id, name, scope = DiceSettings.SETTING_SCOPE.SHARED, defaultValue = false, showIf }) {
        this._createSetting("boolean", id, name, scope, defaultValue, { showIf });
    }

    /**
     * A color picker, with a text field for the hex code.
     * @param {Object} args
     * @param {string} args.id - key of the value in the saved settings
     * @param {string} args.name - label in the settings dialog, can be a localization key
     * @param {string} [args.defaultValue="#ffffff"] - hex code
     */
    addSettingColor({ id, name, scope = DiceSettings.SETTING_SCOPE.SHARED, defaultValue = "#ffffff", showIf }) {
        this._createSetting("color", id, name, scope, defaultValue, { showIf });
    }

    /**
     * A slider, with its value shown next to it.
     * @param {Object} args
     * @param {string} args.id - key of the value in the saved settings
     * @param {string} args.name - label in the settings dialog, can be a localization key
     * @param {number} [args.defaultValue=0]
     * @param {number} [args.min=0]
     * @param {number} [args.max=100]
     * @param {number} [args.step=1]
     */
    addSettingRange({ id, name, scope = DiceSettings.SETTING_SCOPE.SHARED, defaultValue = 0, min = 0, max = 100, step = 1, showIf }) {
        this._createSetting("range", id, name, scope, defaultValue, { min, max, step, showIf });
    }

    /**
     * A file field.
     * @param {Object} args
     * @param {string} args.id - key of the value in the saved settings
     * @param {string} args.name - label in the settings dialog, can be a localization key
     * @param {string} [args.defaultValue=""]
     */
    addSettingFile({ id, name, scope = DiceSettings.SETTING_SCOPE.SHARED, defaultValue = "", showIf }) {
        // Make sure defaultValue is a string)
        defaultValue = defaultValue || "";
        this._createSetting("file", id, name, scope, defaultValue, { showIf });
    }

    /**
     * A dropdown list.
     * @param {Object} args
     * @param {string} args.id - key of the value in the saved settings
     * @param {string} args.name - label in the settings dialog, can be a localization key
     * @param {string|null} [args.defaultValue=null] - one of the keys of options
     * @param {Object} [args.options={}] - { value: label }, ex: { d6: "D6", d20: "D20" }
     */
    addSettingSelect({ id, name, scope = DiceSettings.SETTING_SCOPE.SHARED, defaultValue = null, options = {}, showIf }) {
        this._createSetting("select", id, name, scope, defaultValue, { options, showIf });
    }

    /**
     * A text field.
     * @param {Object} args
     * @param {string} args.id - key of the value in the saved settings
     * @param {string} args.name - label in the settings dialog, can be a localization key
     * @param {string} [args.defaultValue=""]
     */
    addSettingString({ id, name, scope = DiceSettings.SETTING_SCOPE.SHARED, defaultValue = "", showIf }) {
        // Make sure defaultValue is a string
        defaultValue = defaultValue || "";
        this._createSetting("string", id, name, scope, defaultValue, { showIf });
    }

    getDefaultSettings() {
        let settings = this.settings;
        let defaultSettings = {};

        for (let setting of settings) {
            defaultSettings[setting.id] = setting.defaultValue;
        }

        return defaultSettings;
    }

    _buildSettingsLine(setting, diceType, value, inputGroup) {
        //the die type can come from saved data: it is template data, never template source
        const name = `appearance[${diceType}][${inputGroup}][${setting.id}]`;
        const inputName = `{{${setting.id}.name}}`;
        const label = game.i18n.localize(setting.name);
        let line = {
            content: "",
            data: {}
        };
        switch (setting.type) {
            case DiceSettings.SETTING_TYPE.BOOLEAN:
                line.content = `
                    <div class="form-group">
                        <label>${label}</label>
                        <div class="form-fields">
                            <input type="checkbox" name="${inputName}" data-dtype="Boolean" {{checked ${setting.id}.value}} />
                        </div>
                    </div>
                `;

                line.data = {
                    value,
                    name
                };
                break;
            case DiceSettings.SETTING_TYPE.STRING:
                line.content = `
                    <div class="form-group">
                        <label>${label}</label>
                        <div class="form-fields">
                            <input type="text" name="${inputName}" value="{{${setting.id}.value}}" data-dtype="String" />
                        </div>
                    </div>
                `;

                line.data = {
                    value,
                    name
                };
                break;
            case DiceSettings.SETTING_TYPE.COLOR:
                line.content = `
                    <div class="form-group">
                        <label>${label}</label>
                        <div class="form-fields">
                            <input type="text" data-colorpicker name="${inputName}" value="{{${setting.id}.value}}" data-dtype="String" />
                            <input type="color" name="{{${setting.id}.selectorName}}" value="{{${setting.id}.value}}"
                                data-edit="${inputName}" data-${setting.id}Selector />
                        </div>
                    </div>
                `;

                line.data = {
                    value,
                    name,
                    selectorName: `appearance[${diceType}][${inputGroup}][${setting.id}Selector]`
                };
                break;
            case DiceSettings.SETTING_TYPE.RANGE:
                line.content = `
                    <div class="form-group">
                        <label>${label}</label>
                        <div class="form-fields">
                            <input type="range" name="${inputName}" value="{{${setting.id}.value}}" min="{{${setting.id}.min}}" max="{{${setting.id}.max}}" step="{{${setting.id}.step}}" data-dtype="Number">
                            <span class="range-value">{{${setting.id}.value}}</span>
                        </div>
                    </div>
                `;

                line.data = {
                    value,
                    name,
                    min: setting.min,
                    max: setting.max,
                    step: setting.step
                };
                break;
            case DiceSettings.SETTING_TYPE.FILE:
                line.content = `
                    <div class="form-group">
                        <label>${label}</label>
                        <div class="form-fields">
                            <input type="file" name="${inputName}" value="{{${setting.id}.value}}"
                                data-edit="${inputName}" data-${setting.id} />
                        </div>
                    </div>
                `;

                line.data = {
                    value,
                    name
                };
                break;
            case DiceSettings.SETTING_TYPE.SELECT:
                line.content = `
                    <div class="form-group">
                        <label>${label}</label>
                        <div class="form-fields">
                            <select name="${inputName}" data-dtype="String">
                                {{selectOptions ${setting.id}.options selected=${setting.id}.value localize=true}}
                            </select>
                        </div>
                    </div>
                `;

                line.data = {
                    value,
                    name,
                    options: setting.options
                };
                break;
            case DiceSettings.SETTING_FORMATING.SEPARATOR:
                if (setting.name != "")
                    line.content = `<h2>${label}</h2>`;
                else
                    line.content = `<hr />`;
                break;
            case DiceSettings.SETTING_FORMATING.HTML:
                line.content = setting.name;
                break;
        }

        return line;
    }

    _buildSettingsContent(diceType, values, inputGroup, wrapper) {
        let dialogContent = {
            content: "",
            data: {}
        };

        if (!this._settings.length) return dialogContent;

        // generate the content and data for each setting
        for (let setting of this._settings) {
            let line = this._buildSettingsLine(setting, diceType, values[setting.id], inputGroup);
            if (setting.showIf) {
                //the content is the source of a template: no brace of the JSON may reach it
                const showIf = JSON.stringify(setting.showIf).replace(/[&"<{}]/g, char => `&#${char.charCodeAt(0)};`);
                line.content = `<div data-show-if="${showIf}">${line.content}</div>`;
            }
            dialogContent.content += line.content;
            dialogContent.data[setting.id] = line.data;
        }

        dialogContent.content = `<div ${wrapper}="${this.id}">${dialogContent.content}</div>`;

        return dialogContent;
    }
}
