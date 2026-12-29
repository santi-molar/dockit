'use strict';
// Lo corre el desinstalador (instalador/dockit.iss): saca de Claude Code lo que haya agregado Dockit. Sin la clave en los datos, nunca se
// prendió nada y no se toca.
var fs = require('fs'), os = require('os'), path = require('path');
var DATOS = require('../../entorno').DATOS, base = process.env.DOCKIT_CLAUDE_DIR || process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
if (fs.existsSync(path.join(DATOS, 'claude-gancho.json')) && fs.existsSync(path.join(base, 'settings.json'))) process.exitCode = require('./ganchos').escribir(base, 0, '') ? 0 : 1;
