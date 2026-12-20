import { Color } from 'three';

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
        const formatting = Object.values(DiceSettings.SETTING_FORMATING);
        return this._settings.filter((setting) => !formatting.includes(setting.type));
    }

    /**
     * Used by all the addSetting methods below.
     * @param {string} type - a SETTING_TYPE or SETTING_FORMATING value, or a setting type of a package, see addSetting
     * @param {string|null} id - key of the value in the saved settings. null for a separator or HTML
     * @param {string} name - label in the settings dialog. For HTML, the HTML itself
     * @param {number} scope - a SETTING_SCOPE value, see the note at the top
     * @param {any} defaultValue - used until the player changes it
     * @param {Object} [additionalProperties={}] - extra fields kept on the setting, ex: min, max and step of a range
     */
    _createSetting(type, id, name, scope, defaultValue, additionalProperties = {}) {
        //field checks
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
     * @param {string} args.id - key of the value in the saved settings, ex: "frost"
     * @param {string} args.name - label in the settings dialog, can be a localization key
     * @param {boolean} [args.defaultValue=false]
     * @param {string} [args.uniform] - name of a uniform of your shader that gets the value, 1 or 0: `uniform float name;`
     */
    addSettingBoolean({ id, name, scope = DiceSettings.SETTING_SCOPE.SHARED, defaultValue = false, showIf, uniform }) {
        this._createSetting("boolean", id, name, scope, defaultValue, { showIf, uniform });
    }

    /**
     * A color picker, with a text field for the hex code.
     * @param {Object} args
     * @param {string} args.id - key of the value in the saved settings
     * @param {string} args.name - label in the settings dialog, can be a localization key
     * @param {string} [args.defaultValue="#ffffff"] - hex code
     * @param {string} [args.uniform] - name of a uniform of your shader that gets the color, in the color space of the dice colors: `uniform vec3 name;`
     */
    addSettingColor({ id, name, scope = DiceSettings.SETTING_SCOPE.SHARED, defaultValue = "#ffffff", showIf, uniform }) {
        this._createSetting("color", id, name, scope, defaultValue, { showIf, uniform });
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
     * @param {string} [args.uniform] - name of a uniform of your shader that gets the value: `uniform float name;`
     */
    addSettingRange({ id, name, scope = DiceSettings.SETTING_SCOPE.SHARED, defaultValue = 0, min = 0, max = 100, step = 1, showIf, uniform }) {
        this._createSetting("range", id, name, scope, defaultValue, { min, max, step, showIf, uniform });
    }

    /**
     * A picture, picked with the file picker of Foundry. The value is its path.
     * @param {Object} args
     * @param {string} args.id - key of the value in the saved settings
     * @param {string} args.name - label in the settings dialog, can be a localization key
     * @param {string} [args.defaultValue=""] - a path, ex: "ui/parchment.jpg"
     * @param {string} [args.uniform] - name of a uniform of your shader that gets the picture, white when there is none: `uniform sampler2D name;`
     */
    addSettingFile({ id, name, scope = DiceSettings.SETTING_SCOPE.SHARED, defaultValue = "", showIf, uniform }) {
        // Make sure defaultValue is a string)
        defaultValue = defaultValue || "";
        this._createSetting("file", id, name, scope, defaultValue, { showIf, uniform });
    }

    /**
     * A dropdown list.
     * @param {Object} args
     * @param {string} args.id - key of the value in the saved settings
     * @param {string} args.name - label in the settings dialog, can be a localization key
     * @param {string|null} [args.defaultValue=null] - one of the keys of options
     * @param {Object} [args.options={}] - { value: label }, ex: { d6: "D6", d20: "D20" }
     * @param {string} [args.uniform] - name of a uniform of your shader that gets the picked value: `uniform float name;`. The keys of options must then be numbers
     */
    addSettingSelect({ id, name, scope = DiceSettings.SETTING_SCOPE.SHARED, defaultValue = null, options = {}, showIf, uniform }) {
        this._createSetting("select", id, name, scope, defaultValue, { options, showIf, uniform });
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

    /**
     * A setting of a type of your own. Its line in the settings dialog shows the field your class returns in renderSetting.
     * Any other field of args is kept on the setting, ex: min and max.
     * @param {string} type - prefix it with your package id, ex: "my-module.angle"
     * @param {Object} args
     * @param {string} args.id - key of the value in the saved settings
     * @param {string} args.name - label in the settings dialog, can be a localization key
     * @param {*} [args.defaultValue=null] - a text, a number or a boolean
     * @param {string} [args.uniform] - name of a uniform of your shader that gets what settingUniform returns
     */
    addSetting(type, { id, name, scope = DiceSettings.SETTING_SCOPE.SHARED, defaultValue = null, showIf, uniform, ...more }) {
        this._createSetting(type, id, name, scope, defaultValue, { ...more, showIf, uniform });
    }

    /**
     * Override it to draw the field of a setting type of your own. Add your listeners in activateSetting.
     * The field must be one form field (input, select, textarea) with the name given, its value a text, a number or a boolean.
     * Dice So Nice draws the label and the line around it.
     * @param {Object} setting - the setting as added with addSetting, ex: setting.type, setting.id
     * @param {Object} input - name: the name of the field, value: its current value, label: the label of the line
     * @return {string|HTMLElement} the field, as HTML or as an element
     */
    renderSetting(setting, input) {
        return "";
    }

    /**
     * Override it to add listeners to the field of a setting type of your own. Called once for each line, the first time the settings dialog shows it.
     * @param {Object} setting - the setting as added with addSetting
     * @param {HTMLElement} element - the element that contains the field
     */
    activateSetting(setting, element) {
    }

    /**
     * The value a setting sends to its uniform. Override it for a setting type of your own, call super for the others.
     * A range or a select gives a number, a checkbox 1 or 0, a color a three.js Color.
     * @param {Object} setting - the setting as added with addSetting
     * @param {*} value - the value of the setting for the die
     * @return {number|Color|Vector2|Vector3|Vector4} the value of the uniform
     */
    settingUniform(setting, value) {
        switch (setting.type) {
            case DiceSettings.SETTING_TYPE.COLOR:
                return new Color(value);
            case DiceSettings.SETTING_TYPE.BOOLEAN:
                return value ? 1 : 0;
            default:
                return Number(value);
        }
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
                            <file-picker type="image" name="${inputName}" value="{{${setting.id}.value}}"></file-picker>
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
            default:
                line.content = `
                    <div class="form-group">
                        <label>${label}</label>
                        <div class="form-fields" data-setting-field="${inputGroup}" data-setting-name="${inputName}" data-setting-value="{{${setting.id}.json}}"></div>
                    </div>
                `;

                line.data = {
                    value,
                    name,
                    json: JSON.stringify(value ?? null)
                };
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
