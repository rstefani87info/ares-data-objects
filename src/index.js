import { isIterable, mapArrayAsObject } from "@ares/data-arrays";
import { encrypt as encryptIt } from "@ares/data-crypto";
import { deleteByPropertyPath, getByPropertyPath, setByPropertyPath } from "@ares/data/scripts";

/**
 * @prototype {Object}
 * @param {Object} this_object
 * @param {string} alias
 *
 * Find property key by alias
 */

function toMatcherFromKey(key) {
  if (typeof key !== "string") { return null; }
  const trimmed = key.trim();
  if (!trimmed) { return null; }
  if (trimmed.startsWith("/") && trimmed.lastIndexOf("/") > 0) {
    const lastSlash = trimmed.lastIndexOf("/");
    const source = trimmed.slice(1, lastSlash);
    const flags = trimmed.slice(lastSlash + 1);
    try { return new RegExp(source, flags); } catch { return null; }
  }
  if (trimmed.startsWith("^") || trimmed.endsWith("$")) {
    try { return new RegExp(trimmed); } catch { return null; }
  }
  return null;
}

function normalizeRegex(matcher) {
  if (!(matcher instanceof RegExp)) { return null; }
  const flags = matcher.flags.includes("g") || matcher.flags.includes("y") ? matcher.flags.replace(/[gy]/g, "") : matcher.flags;
  if (flags === matcher.flags) { return matcher; }
  try { return new RegExp(matcher.source, flags); } catch { return matcher; }
}


function findKeyByRegExpAlias(this_object, alias) {
  const matcher = normalizeRegex(alias);
  for (const k in this_object) {
    matcher.lastIndex = 0;
    if (matcher.test(k)) { return k; }
  }
  return undefined;
}

function findKeyByStringMatchers(this_object, aliasString) {
  for (const k in this_object) { if (k === aliasString) { return k; } }
  for (const k in this_object) {
    const keyMatcher = toMatcherFromKey(k);
    if (!keyMatcher) { continue; }
    keyMatcher.lastIndex = 0;
    if (keyMatcher.test(aliasString)) { return k; }
  }
  return undefined;
}

function findKeyByFuzzy(this_object, aliasString) {
  const aliasLower = aliasString.toLowerCase();
  for (const k in this_object) { if (k.toLowerCase() === aliasLower) { return k; } }
  for (const k in this_object) { if (k.startsWith(aliasString)) { return k; } }
  for (const k in this_object) { if (k.includes(aliasString)) { return k; } }
  return undefined;
}

export function findPropKeyByAlias(this_object, alias) {
  if (!this_object || alias === null || alias === undefined) { return undefined; }
  if (alias instanceof RegExp) {
    return findKeyByRegExpAlias(this_object, alias);
  }
  const aliasString = String(alias);
  const matcherResult = findKeyByStringMatchers(this_object, aliasString);
  if (matcherResult !== undefined) { return matcherResult; }
  return findKeyByFuzzy(this_object, aliasString);
}
/**
 * @prototype {Object}
 * @param {Object} this_object
 * @param {string} alias
 *
 * Find property value by alias
 */
export function findPropValueByAlias(this_object, alias) {
  const key = findPropKeyByAlias(this_object, alias);
  return key !== undefined ? this_object?.[key] : undefined;
}

/**
 * @prototype {Object}
 * @param {Object} this_object
 * @param {string} alias
 *
 * Setup a property alias for the object property that match the alias regexp
 */
export function setupPropertyAlias(this_object, alias) {
  if (!this_object || !alias) {
    return null;
  }
  if (Object.prototype.hasOwnProperty.call(this_object, alias)) {
    return this_object;
  }
  Object.defineProperty(this_object, alias, {
    configurable: true,
    enumerable: false,
    get() {
      return findPropValueByAlias(this, alias);
    },
    set(value) {
      const key = findPropKeyByAlias(this, alias);
      if (key !== undefined) {
        this[key] = value;
      }
    },
  });
  return this_object;
}

/**
 * Creates a deep clone of an object, including all its methods.
 *
 * @param {Object} obj - The object to clone.
 * @return {Object} The cloned object.
 * @prototype {Object}
 */
export function cloneWithMethods(obj) {
  const newObj = Object.create(Object.getPrototypeOf(obj));
  for (const key in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      if (typeof obj[key] === "function") {
        newObj[key] = obj[key].bind(newObj);
      } else {
        newObj[key] = obj[key];
      }
    }
  }
  return newObj;
}

/**
 * Compare two objects to see if they are equal based on this_object keys and values
 *
 * @param {Object} this_object
 * @param {Object} other
 * @return {boolean}
 * @prototype {Object}
 */
export function fieldsMatch(this_object, other) {
  return Object.keys(this_object).every((k) => this_object[k] === other[k]);
}

export function onPropertyChange(this_object, key, callback) {
  if (!this_object || !key) {
    return null;
  }
  const descriptor = Object.getOwnPropertyDescriptor(this_object, key);
  const originalGetter = descriptor?.get;
  const originalSetter = descriptor?.set;
  let currentValue =
    descriptor && "value" in descriptor ? descriptor.value : this_object[key];

  Object.defineProperty(this_object, key, {
    configurable: true,
    enumerable: descriptor?.enumerable ?? true,
    get() {
      return originalGetter ? originalGetter.call(this) : currentValue;
    },
    set(value) {
      const previousValue = originalGetter
        ? originalGetter.call(this)
        : currentValue;
      if (originalSetter) {
        originalSetter.call(this, value);
      } else {
        currentValue = value;
      }
      if (typeof callback === "function") {
        callback(value, key, this_object, previousValue);
      }
    },
  });
  return this_object;
}


function handleFuseMissing(this_object, other) {
  if (!this_object && !other) { return null; }
  if (!this_object) { return Array.isArray(other) ? [...other] : { ...other }; }
  if (!other) { return Array.isArray(this_object) ? [...this_object] : { ...this_object }; }
  return undefined;
}

function fuseObjectProperties(this_object, other) {
  const ret = {};
  new Set([...Object.keys(this_object), ...Object.keys(other)]).forEach((key) => {
    if (this_object[key] && this_object[key] instanceof Object && other[key] && other[key] instanceof Object) {
      ret[key] = fuseObjects(this_object[key], other[key]);
    } else {
      if (Object.prototype.hasOwnProperty.call(this_object, key)) { ret[key] = this_object[key]; }
      if (Object.prototype.hasOwnProperty.call(other, key)) { ret[key] = other[key]; }
    }
  });
  return ret;
}

function doFuseTwoObjects(this_object, other) {
  const missingResult = handleFuseMissing(this_object, other);
  if (missingResult !== undefined) { return missingResult; }
  if (Array.isArray(this_object) && Array.isArray(other)) { return [...this_object, ...other]; }
  if (this_object instanceof Object && other instanceof Object) {
    return fuseObjectProperties(this_object, other);
  }
  return null;
}

/**
 * Fuse two objects together, combining all their properties. If the objects have properties with the same name, the value of the property in the second object is used.
 * If the value of the property in either object is an object itself, the objects are fused again recursively.
 * @param {Object} this_object - The first object to fuse
 * @param {Object} other - The second object to fuse
 * @return {Object} The fused object
 * @prototype {Object}
 */
export function fuseObjects(this_object, other, ...others) {
  const results = doFuseTwoObjects(this_object, other);

  if (!others || !others.length) {
    return results;
  }
  return fuseObjects(results, ...others);
}

/**
 * Map the children of an object to a new object.
 * @param {Object} this_object - The object to map.
 * @param {Object} childrenMapper - The mapping function to apply to each child.
 * @return {Object} The mapped object.
 * @prototype {Object}
 */

export function mapObject(this_object, childrenMapper) {
  if (!this_object) {
    return this_object;
  }
  if (typeof this_object === "string") {
    return mapObject(JSON.parse(this_object), childrenMapper);
  }
  if (typeof this_object !== "object") {
    throw new Error("mapObject expects an object as input");
  }
  if (!childrenMapper) {
    return childrenMapper;
  }
  if (typeof childrenMapper !== "object") {
    return {};
  }
  const initialized = {};
  Object.entries(childrenMapper).forEach(([key, value]) => {
    initialized[key] = typeof value === "function" ? value(this_object) : value;
    initialized[key] =
      typeof value === "object" ? mapObject(this_object[key], value) : value;
    initialized[key] = value === undefined ? this_object[key] : null;
  });
  return initialized;
}

/**
 * Exclude specified properties from an object and return a new object without those properties.
 * @param {Object} this_object - The object to exclude properties from.
 * @param {...string} propNames - The names of the properties to exclude.
 * @return {Object} A new object without the specified properties.
 * @prototype {Object}
 *
 */
export function excludeObjectProperties(this_object, ...propNames) {
  if (!this_object) {
    return this_object;
  }
  if (typeof this_object === "string") {
    return excludeObjectProperties(JSON.parse(this_object), ...propNames);
  }
  if (typeof this_object !== "object") {
    throw new Error("excludeObjectProperties expects an object as input");
  }
  const result = { ...this_object };
  propNames.forEach((propName) => {
    if (Object.prototype.hasOwnProperty.call(result, propName)) {
      delete result[propName];
    }
  });
  return result;
}

/**
 *
 * @param {*} this_left
 * @param {*} right
 * @returns {boolean}
 *
 * @prototype {Object}
 */

export function equals(this_left, right, constructorNameCompare = false) {
  return (
    Object.is(this_left, right) ||
    Object.is(
      sortProperties(this_left, constructorNameCompare),
      sortProperties(right, constructorNameCompare),
    )
  );
}

export function sortProperties(this_object, includeConstructorName = false) {
  const isStructuredSequence =
    Array.isArray(this_object) ||
    typeof this_object === "string" ||
    this_object instanceof Set ||
    this_object instanceof Map ||
    ArrayBuffer.isView(this_object);

  if (isStructuredSequence && isIterable(this_object)) {
    return mapArrayAsObject(this_object, false);
  }
  if (typeof this_object !== "object") {
    throw new Error("invalidObject");
  }
  const objectBaseCopy = { ...this_object };
  if (includeConstructorName) {
    objectBaseCopy["@class"] = this_object.constructor;
  }
  const objectCopy = {};
  let keys = Object.keys(objectBaseCopy);
  keys.sort();
  keys = keys.filter(
    (k) => objectBaseCopy[k] !== null && objectBaseCopy[k] !== undefined,
  );
  keys.forEach((k) => {
    objectCopy[k] = objectBaseCopy[k];
    if (typeof objectCopy[k] === "object") {
      objectCopy[k] = sortProperties(objectCopy[k]);
    }
  });
  return objectCopy;
}

export function encrypt(this_object, algorithm = "sha256") {
  if (!this_object) {
    return null;
  }
  return encryptIt(JSON.stringify(sortProperties(this_object)), algorithm);
}

export function matches(this_object, filter) {
  if (isIterable(filter)) {
    return filter.every((stage) => matches(this_object, stage));
  }
  if (!filter || typeof filter !== "object") {
    return Boolean(filter);
  }
  if (Object.prototype.hasOwnProperty.call(filter, "$match")) {
    return matches(filter.$match, this_object);
  }
  return Object.entries(filter).every(([key, condition]) => {
    if (key === "$and") {
      return condition.every((part) => matches(this_object, part));
    }
    if (key === "$or") {
      return condition.some((part) => matches(this_object, part));
    }
    if (key === "$nor") {
      return condition.every((part) => !matches(this_object, part));
    }
    if (key === "$not") {
      return !matches(this_object, condition);
    }
    return matchesFilterValue(readFilterValue(this_object, key), condition);
  });
}


export function normalizeFilters(filter) {
  if (!filter) {
    return null;
  }
  if (typeof filter === "function") {
    return filter;
  }
  if (typeof filter === "object") {
    return (record) => matches({ ...record }, filter);
  }
  throw new Error("unsupportedFilterFormat");
}


function evaluateComparisonOperator(operator, value, expected) {
  if (["$eq", "==", "===", "="].includes(operator)) { return equals(value, expected); }
  if (["$ne", "!=", "!==", "<>"].includes(operator)) { return !equals(value, expected); }
  if (["$gt", ">"].includes(operator)) { return value > expected; }
  if (["$gte", ">="].includes(operator)) { return value >= expected; }
  if (["$lt", "<"].includes(operator)) { return value < expected; }
  if (["$lte", "<="].includes(operator)) { return value <= expected; }
  return undefined;
}

function evaluateCollectionOperator(operator, value, expected) {
  if (["$in", "in"].includes(operator)) { return expected.some((item) => matchesFilterValue(value, item)); }
  if (["$nin", "nin"].includes(operator)) { return expected.every((item) => !matchesFilterValue(value, item)); }
  if (["$exists", "exists"].includes(operator)) { return (value !== undefined) === Boolean(expected); }
  if (["$not", "not"].includes(operator)) { return !matchesFilterValue(value, expected); }
  return undefined;
}

function evaluateFilterOperator(operator, value, expected, additionalFileterDriver) {
  const cmp = evaluateComparisonOperator(operator, value, expected);
  if (cmp !== undefined) { return cmp; }
  const col = evaluateCollectionOperator(operator, value, expected);
  if (col !== undefined) { return col; }
  if (additionalFileterDriver && typeof additionalFileterDriver === 'function') {
    const ret = additionalFileterDriver(operator, value, expected);
    if (ret) { return ret; }
  }
  throw new Error(`unsupportedFilterOperator`);
}
export function matchesFilterValue(value, condition, additionalFileterDriver) {

  if (
    !condition ||
    typeof condition !== "object" ||
    condition instanceof RegExp
  ) {
    return isIterable(value)
      ? value.some((item) => equals(item, condition))
      : equals(value, condition);
  }
  return Object.entries(condition).every(([operator, expected]) => {
    operator = operator.toLowerCase();
    if (["$regex", "regex"].includes(operator)) {
      return new RegExp(
        expected,
        condition.$options ?? condition.options ?? "",
      ).test(value ?? "");
    }
    return evaluateFilterOperator(operator, value, expected, additionalFileterDriver);
  });
}

function readFilterValue(record, path) {
  return path
    .split(".")
    .reduce((value, part) => (value === null || value === undefined ? undefined : value[part]), record);
}

export function compareValues(left, right) {
  if (equals(left, right)) {
    return 0;
  }
  if (left === undefined || left === null) {
    return -1;
  }
  if (right === undefined || right === null) {
    return 1;
  }
  return left < right ? -1 : 1;
}

function cloneObject(obj) {
  return (obj.clone ?? null) && typeof obj.clone === 'function' ? obj.clone() : { ...obj };
}

function cloneArray(arr) {
  return (arr.clone ?? null) && typeof arr.clone === 'function' ? arr.clone() : [...arr];
}

export function clone(this_everything){
  if (this_everything && typeof this_everything === 'object') {
    if (Array.isArray(this_everything)) { return cloneArray(this_everything); }
    return cloneObject(this_everything);
  }
  return this_everything;
}

export function setAsCallable(this_everything, callableAction) {
    Object.setPrototypeOf(
        callableAction,
        this_everything.constructor.prototype
    );

    return new Proxy(callableAction, {
        get(target, prop, receiver) {
            if (prop in this_everything) {
                const value = Reflect.get(this_everything, prop);

                return typeof value === 'function'
                    ? value.bind(this_everything)
                    : value;
            }

            return Reflect.get(target, prop, receiver);
        },

        set(_, prop, value) {
            return Reflect.set(this_everything, prop, value);
        }
    });
}


/**
 * 
 * @param {*} this_obj 
 * @param {string|function} innerTarget Property path or function that returns inner target.
 * @param  {object[]} wrappers 
 * @returns {Proxy} Proxy object.
 * 
 * @prototype {object|Array|string|number|boolean} this_obj
 */
export function facade(this_obj, ...wrappers) {
   
  if(wrappers.length === 0) {return this_obj;}
  const mapper =  wrappers.reduce((acc, prop) => {
    const subTarget = prop.subTarget;
    const k = prop.newName ?? prop.name;
    acc[k] = prop;
    if([undefined,null].includes(prop.deleter)){
      acc[k].deleter = (target)=>delete getByPropertyPath(target,subTarget)[prop.name];
    }
    if([undefined,null].includes(prop.getter)){
      acc[k].getter = (target)=>getByPropertyPath(target,subTarget)[prop.name];
    }
    if([undefined,null].includes(prop.setter)){
      acc[k].setter = (target, value)=>getByPropertyPath(target,subTarget)[prop.name] = value;
    }
    return acc;
  }, {});
  
  return new Proxy(this_obj, {
    get(target, prop, receiver) {
      if (prop in mapper) {
        return mapper[prop].getter(target);
      }
      return Reflect.get(target, prop, receiver);
    },
    
    set(target, prop, value) {
      if (prop in mapper) {
        mapper[prop].setter(target, value);
        return true;
      }
      return Reflect.set(target, prop, value);
    },

    deleteProperty(target, prop) {
      if (prop in mapper) {
        mapper[prop].deleter(target);
        return true;
      }
      return Reflect.deleteProperty(target, prop);
    },

    ownKeys(target) {
      const targetKeys = Reflect.ownKeys(target);
      const innerTargetKeys = Object.keys(mapper);
      return new Set([...targetKeys, ...innerTargetKeys]).values();
    }
  });
}

/**
 * Crea un facade Proxy su `target` che inoltra un set di property/methods
 * a path interni dell'oggetto, senza esporre direttamente gli interni.
 * 
 * Usa due array paralleli:
 *   aliasPaths[N] = nome proprietà "esterno" esposto sul facade
 *   realPaths[N]  = property path (punti separati) che viene rediretto
 * 
 * Se aliasPaths = ["items", "add"]  e realPaths = ["_cache.items", "_cache.append"]
 * allora   proxy.items  →  target._cache.items
 *          proxy.add(x) →  target._cache.append(x)
 * 
 * Per i metodi viene fatto auto-bind al path reale.
 * 
 * @param {object} target 
 * @param {string[]} aliasPaths  - nomi proprietà esposti
 * @param {string[]} realPaths   - path reali corrispondenti
 * @returns {Proxy}
 */
export function wrapObject(target, aliasPaths, realPaths) {
  const len = Math.min(aliasPaths.length, realPaths.length);
  const mapper = Object.create(null);
  for (let i = 0; i < len; i++) {
    const alias = aliasPaths[i];
    const real = realPaths[i];
    if (!alias || !real) {continue;}
    mapper[alias] = real;
  }

  return new Proxy(target, {
    get(t, prop, receiver) {
      if (prop in mapper) {
        const realVal = getByPropertyPath(t, mapper[prop]);
        if (typeof realVal === "function") {
          const parent = getByPropertyPath(t, mapper[prop].split(".").slice(0, -1).join("."));
          return realVal.bind(parent ?? t);
        }
        return realVal;
      }
      return Reflect.get(t, prop, receiver);
    },
    set(t, prop, value) {
      if (prop in mapper) {
        setByPropertyPath(t, mapper[prop], value);
        return true;
      }
      return Reflect.set(t, prop, value);
    },
    deleteProperty(t, prop) {
      if (prop in mapper) {
        deleteByPropertyPath(t, mapper[prop]);
        return true;
      }
      return Reflect.deleteProperty(t, prop);
    },
    ownKeys(t) {
      const base = Reflect.ownKeys(t);
      const mapped = Object.keys(mapper);
      return Array.from(new Set([...base, ...mapped]));
    },
    has(t, prop) {
      if (prop in mapper) {return true;}
      return Reflect.has(t, prop);
    }
  });
}
   
