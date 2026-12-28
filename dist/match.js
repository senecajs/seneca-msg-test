/* Copyright (c) 2018-2026 Voxgig and other contributors, MIT License */
'use strict';
Object.defineProperty(exports, "__esModule", { value: true });
exports.Joi = void 0;
exports.match = match;
// Matches the reply or the error of a call against the values that a spec
// expects. (From the optioner package, version 5, by the same author.)
const Hoek = require('@hapi/hoek');
const Joi = require('joi');
exports.Joi = Joi;
// The validation error when `actual` does not match `expected`, otherwise
// undefined. Literals must be present and equal, Joi schemas are used as
// they are, nested objects and arrays are matched recursively, and
// properties that are not expected are ignored.
function match(expected, actual) {
    const schema = make_schema(Joi.object().unknown(), expected);
    const view = index_arrays(expected, Hoek.clone(actual) || {});
    return schema.validate(view).error;
}
function make_schema(schema, expected) {
    const keys = {};
    for (const key in expected) {
        const val = expected[key];
        keys[key] = is_nested(val) ?
            // The default makes a missing object fail on the properties in it.
            make_schema(Joi.object().default().unknown(), val) :
            Joi.isSchema(val) ? val : Joi.any().required().valid(val);
    }
    return schema.keys(keys);
}
// An expected array is matched by index, so the array in its place becomes
// an object with the indexes as keys. Changes `actual`.
function index_arrays(expected, actual) {
    if (null == actual || 'object' !== typeof actual) {
        return actual;
    }
    if (Array.isArray(expected) && Array.isArray(actual)) {
        actual = Object.assign({}, actual);
    }
    for (const key in expected) {
        if (is_nested(expected[key]) && null != actual[key]) {
            actual[key] = index_arrays(expected[key], actual[key]);
        }
    }
    return actual;
}
function is_nested(val) {
    return null != val && 'object' === typeof val && !Joi.isSchema(val);
}
//# sourceMappingURL=match.js.map