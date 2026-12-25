// SPDX-License-Identifier: AGPL-3.0-or-later
pragma solidity 0.8.33;

import {Collection} from './Collection.sol';
import {Clones} from '@openzeppelin/contracts/proxy/Clones.sol';

/// @title CollectionFactory
/// @notice Opens a collection for an artist and keeps no rights over it
contract CollectionFactory {
  address public immutable implementation;

  event CollectionCreated(
    address indexed collection, address indexed artist, uint256 royaltyBps, Collection.Details details
  );

  constructor(address market) {
    implementation = address(new Collection(market));
  }

  function create(Collection.Details calldata details, uint96 royaltyBps) external returns (Collection collection) {
    collection = _clone(details, royaltyBps);
    collection.initialize(msg.sender, msg.sender, royaltyBps, details);
  }

  function createAndMint(
    Collection.Details calldata details,
    uint96 royaltyBps,
    Collection.Work calldata work,
    bytes[] calldata file
  ) external returns (Collection collection) {
    collection = _clone(details, royaltyBps);
    collection.initialize(address(this), msg.sender, royaltyBps, details);
    collection.mint(msg.sender, work, file);
    collection.transferOwnership(msg.sender);
  }

  function createAndPublish(
    Collection.Details calldata details,
    uint96 royaltyBps,
    Collection.Work calldata work,
    bytes[] calldata file,
    Collection.Release calldata release
  ) external returns (Collection collection) {
    collection = _clone(details, royaltyBps);
    collection.initialize(address(this), msg.sender, royaltyBps, details);
    collection.publishEdition(work, file, release);
    collection.transferOwnership(msg.sender);
  }

  function _clone(Collection.Details calldata details, uint256 royaltyBps) private returns (Collection collection) {
    collection = Collection(Clones.clone(implementation));
    emit CollectionCreated(address(collection), msg.sender, royaltyBps, details);
  }
}
