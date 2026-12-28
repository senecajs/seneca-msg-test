/* Copyright (c) 2018-2026 Voxgig and other contributors, MIT License */
'use strict';
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_util_1 = __importDefault(require("node:util"));
const strict_1 = __importDefault(require("node:assert/strict"));
const seneca_1 = __importDefault(require("seneca"));
const match_1 = require("./match");
const Hoek = require('@hapi/hoek');
const Inks = require('inks');
const spec_schema = match_1.Joi.object({
    init: match_1.Joi.function(),
    test: match_1.Joi.boolean().default(true),
    log: match_1.Joi.boolean().default(false),
    data: match_1.Joi.object().unknown().default({}),
    context: match_1.Joi.object().unknown().default({}),
    fix: match_1.Joi.string().default(''), // DEPRECATED, use pattern instead
    pattern: match_1.Joi.string().default(''),
    delegates: match_1.Joi.object()
        .pattern(/^/, match_1.Joi.array().items(match_1.Joi.object().allow(null)))
        .default({}),
    allow: match_1.Joi.object({
        missing: match_1.Joi.boolean().default(false),
    }).default(),
    calls: match_1.Joi.alternatives().try(match_1.Joi.function(), match_1.Joi.array().items(match_1.Joi.object({
        name: match_1.Joi.string().min(1),
        print: match_1.Joi.boolean().default(false),
        print_context: match_1.Joi.boolean().default(false),
        pattern: match_1.Joi.string().min(3),
        params: match_1.Joi.alternatives()
            .try(match_1.Joi.object().unknown(), match_1.Joi.func())
            .default({}),
        out: match_1.Joi.alternatives()
            .try(match_1.Joi.object().unknown(), match_1.Joi.array())
            .allow(null),
        err: match_1.Joi.object().unknown(),
        delegate: match_1.Joi.alternatives(match_1.Joi.string(), match_1.Joi.array(), match_1.Joi.func()),
        verify: match_1.Joi.func(),
        run: match_1.Joi.boolean(),
        line: match_1.Joi.string(),
    }))),
}).unknown();
function msg_test(seneca, spec) {
    // Seneca instance is optional
    if (seneca && !seneca.seneca) {
        spec = seneca;
        seneca = null;
    }
    // The calls are changed by a run, so work on a copy.
    const checked = spec_schema.validate(Hoek.clone(spec) || {});
    if (checked.error) {
        throw checked.error;
    }
    spec = checked.value;
    (0, strict_1.default)('object' === typeof spec.delegates);
    if (null == seneca) {
        seneca = (0, seneca_1.default)().test();
    }
    if (spec.init) {
        seneca = spec.init(seneca);
    }
    // top level `pattern` replaces `fix`; `fix` deprecated as does not override
    spec.pattern = '' === spec.pattern ? spec.fix : spec.pattern;
    // The definition of each named delegate: the arguments of
    // `seneca.delegate(fixedmsg, fixedmeta)`. Every run builds its
    // delegates from these into a new `spec.delegates`, so that the test
    // function can run more than once.
    const delegate_defs = spec.delegates;
    test.run = intern.run;
    return test;
    async function test() {
        await intern.ready(seneca);
        if (spec.test) {
            seneca.test(null, spec.log ? 'print' : null);
        }
        var datajson = JSON.stringify(spec.data);
        await seneca.post('role:mem-store,cmd:import', {
            merge: true,
            json: datajson,
            default$: {},
        });
        let calls = Array.isArray(spec.calls) ? spec.calls : spec.calls(LN);
        intern.missing_messages(seneca, spec, calls);
        spec.delegates = {};
        Object.keys(delegate_defs).forEach((dk) => {
            spec.delegates[dk] = seneca.delegate.apply(seneca, delegate_defs[dk]);
        });
        await intern.run(seneca, spec, calls);
    }
}
// Limits of the text of a message in a report.
const MAX_DEPTH = 3;
const MAX_ITEMS = 11;
const intern = {
    // Wait until the instance has finished loading plugins and pending
    // work. Resolves promptly when the instance is already idle, which is
    // the usual case for test instances created at file load time.
    ready: async function (seneca) {
        await seneca.ready();
    },
    // Plain object view of an error, for matching against `call.err`.
    // The match works on a clone, which drops the non-enumerable `message`
    // of an Error, so `message` and `name` are copied explicitly, along
    // with the enumerable properties that the action set on its error,
    // such as `code` and `details` (Seneca 4 passes the action's own
    // error through).
    error_view: function (err) {
        const view = Object.assign({}, err);
        view.message = err.message;
        view.name = err.name;
        // An error built from another error (for example by Seneca's error
        // helper) keeps that error in `orig`: view it the same way.
        if (err.orig instanceof Error) {
            view.orig = intern.error_view(err.orig);
        }
        return view;
    },
    // Location of the call in the spec file, when recorded by `LN`.
    where: function (call) {
        return call.line ? ' (' + call.line + ')' : '';
    },
    run: async function (seneca, spec, calls) {
        let callmap = spec.context;
        return new Promise((resolve, reject) => {
            next_call(0, function (err) {
                if (err) {
                    return reject(err);
                }
                else {
                    return resolve();
                }
            });
        });
        function next_call(call_index, done) {
            try {
                if (calls.length <= call_index) {
                    return done();
                }
                var call = calls[call_index];
                if (false === call.run) {
                    return setImmediate(next_call.bind(null, call_index + 1, done));
                }
                var params = {};
                if ('function' === typeof call.params) {
                    params = call.params(call, callmap, spec, seneca);
                }
                else {
                    params = Inks(call.params, callmap);
                }
                var print = spec.print || call.print;
                if (print) {
                    console.log('\n\nCALL   : ', call.pattern, params);
                }
                if (call.print_context) {
                    console.dir(callmap, { depth: 3, colors: true });
                }
                var msg = Object.assign({}, params, intern.parse_pattern(seneca, spec.pattern), intern.parse_pattern(seneca, call.pattern));
                var msgstr = intern.message_text(seneca, msg);
                call.msgstr = msgstr;
                let errname = (null == call.name ? '' : call.name + '~') + msgstr + intern.where(call);
                var instance = intern.handle_delegate(seneca, call, callmap, spec);
                instance.act(msg, function (err, out, meta) {
                    try {
                        check_reply(err, out, meta);
                    }
                    catch (e) {
                        // From `verify`, or from a rule that Joi can not use. Seneca
                        // would only log it, and the run would never end.
                        done(e);
                    }
                });
                function check_reply(err, out, meta) {
                    // initial call meta data - allows self-refs in validation
                    if (call.name) {
                        callmap[call.name] = {
                            top_pattern: spec.pattern,
                            pattern: call.pattern,
                            params: params,
                            msg: msg,
                            err: err,
                            out: out,
                            meta: meta,
                        };
                    }
                    if (print) {
                        console.log('ERROR  : ', err);
                        console.log('RESULT : ', node_util_1.default.inspect(out, { depth: null, colors: true }));
                    }
                    if (null == call.err) {
                        if (null != err) {
                            return done(new Error('Error not expected for: ' + errname + ', err: ' + err));
                        }
                    }
                    else {
                        if (null == err) {
                            return done(new Error('Error expected for: ' + errname + ', was null'));
                        }
                        let mismatch = (0, match_1.match)(call.err, intern.error_view(err));
                        if (mismatch) {
                            return done(new Error('Error for: ' +
                                errname +
                                ' was invalid: ' +
                                mismatch.message));
                        }
                    }
                    if (null === call.out) {
                        if (null != out) {
                            return done(new Error('Output not expected for: ' + errname + ', out: ' + out));
                        }
                    }
                    else if (null != call.out) {
                        if (null == out) {
                            return done(new Error('Output expected for: ' + errname + ', was null'));
                        }
                        else {
                            var current_call_out = Inks(call.out, callmap, {
                                exclude: (k, v) => match_1.Joi.isSchema(v, { legacy: true }),
                            });
                            let mismatch = (0, match_1.match)(current_call_out, out);
                            if (mismatch) {
                                return done(new Error('Output for: ' +
                                    errname +
                                    ' was invalid: ' +
                                    mismatch.message));
                            }
                        }
                    }
                    if (null != call.verify) {
                        call.result = { msg, err, out, meta };
                        // TODO: handle Joi validation result
                        let result = call.verify(call, callmap, spec, instance);
                        if (null != result && true !== result) {
                            return done(new Error('Verify of: ' +
                                errname +
                                ' failed: ' +
                                (result.message || result)));
                        }
                    }
                    if (call.name) {
                        callmap[call.name] = {
                            top_pattern: spec.pattern,
                            pattern: call.pattern,
                            params: params,
                            msg: msg,
                            err: err,
                            out: out,
                            meta: meta,
                        };
                    }
                    setImmediate(next_call.bind(null, call_index + 1, done));
                }
            }
            catch (e) {
                return done(e);
            }
        }
    },
    // TODO: support a default delegate
    handle_delegate: function (instance, call, callmap, spec) {
        if (call.delegate) {
            if ('string' === typeof call.delegate) {
                instance = spec.delegates[call.delegate];
                if (null == instance) {
                    throw new Error('Delegate not defined: ' +
                        call.delegate +
                        '. Message was: ' +
                        call.msgstr +
                        intern.where(call));
                }
            }
            else if (Array.isArray(call.delegate)) {
                return instance.delegate.apply(instance, call.delegate);
            }
            else if ('function' === typeof call.delegate) {
                return call.delegate.call(instance, call, callmap, spec);
            }
            else {
                throw new Error('Unknown delegate reference: ' +
                    node_util_1.default.inspect(call.delegate) +
                    '. Message was: ' +
                    call.msgstr +
                    intern.where(call));
            }
        }
        return instance;
    },
    // A message as short text for reports, in the form of a pattern string,
    // as in {id:i0,role:shop,cmd:get}. A string that would be read as
    // something else is in quotes, so that "1" is told from 1.
    message_text: function (seneca, val, depth = 0) {
        if (Array.isArray(val)) {
            return MAX_DEPTH <= depth ? '[...]' : '[' + val
                .slice(0, MAX_ITEMS)
                .map((item) => intern.message_text(seneca, item, depth + 1))
                .join(',') + ']';
        }
        if (null != val && 'object' === typeof val) {
            return MAX_DEPTH <= depth ? '{...}' : '{' + Object.keys(val)
                .filter((key) => !key.includes('$') && 'function' !== typeof val[key])
                .slice(0, MAX_ITEMS)
                .map((key) => key + ':' + intern.message_text(seneca, val[key], depth + 1))
                .join(',') + '}';
        }
        return 'string' === typeof val ?
            seneca.util.pattern({ a: val }).substring(2) : String(val);
    },
    // Read as Seneca reads a pattern string, so that values get the types
    // that they have in the patterns of the actions.
    parse_pattern: function (seneca, pattern) {
        return seneca.util.Jsonic(pattern || '') || {};
    },
    missing_messages: function (seneca, spec, calls) {
        var foundmsgs = seneca
            .list(spec.pattern)
            .map((msg) => seneca.util.pattern(msg));
        const specmsgs = [];
        calls.forEach((call) => {
            specmsgs.push(Object.assign({}, intern.parse_pattern(seneca, spec.pattern), intern.parse_pattern(seneca, call.pattern)));
        });
        // remove msgs once found
        specmsgs.forEach((msg) => {
            var found = seneca.find(msg);
            if (found) {
                foundmsgs = foundmsgs.filter((msg) => msg != found.pattern);
            }
        });
        // there should be none left - all should be found
        if (0 < foundmsgs.length && !spec.allow.missing) {
            throw new Error('Test calls not defined for: ' + foundmsgs.join('; '));
        }
    },
};
// Get line number of test message in spec file.
// Use as an extra value in msg: `+LN()`
function LN(t) {
    var line = new Error().stack
        .split('\n')[2]
        .match(/[\/\\]([^./\\]+)[^/\\]*\.js:(\d+):/)
        .filter((_x, i) => i == 1 || i == 2)
        .join('~');
    if (null == t) {
        return ',LN:' + line;
    }
    else {
        t.line = line;
        return t;
    }
}
msg_test.MsgTest = msg_test;
msg_test.Joi = match_1.Joi;
msg_test.LN = LN;
msg_test.intern = intern;
exports.default = msg_test;
if ('undefined' !== typeof module) {
    module.exports = msg_test;
}
//# sourceMappingURL=msg-test.js.map